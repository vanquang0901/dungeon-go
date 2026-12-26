/**
 * Vạc Giả Kim (Group C): thả ba nguyên liệu đúng thứ tự lúc bong bóng chuyển
 * xanh, sau mỗi lần thả giữ lửa cho kim nhiệt nằm trong vạch, cuối cùng khuấy
 * theo mũi tên. Điểm = độ chuẩn 0..100 (thả 35% + giữ lửa 30% + khuấy 35%);
 * lớp chế tác bên ngoài đổi độ chuẩn thành chất lượng bằng `brewQuality`.
 */

import { clamp, clamp01, ease, lerp, smooth, TAU } from "../core/math";
import { BREW_BY_ID, BREW_QUALITY, BREW_RECIPES, type BrewRecipe, brewQuality } from "../meta/crafting";
import { MAT_BY_ID, type MatId } from "../meta/materials";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, mix, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, darkPanel, drawHero, hash, hints, hudTop, inRect, type Judge, JUDGE_COLOR, judgePop, K, keycap, label, meter, MiniFx,
  paintGround, paintMoon, paintSky, paintVignette, panel, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H } from "./types";

type Phase = "drop" | "heat" | "stir" | "end";

interface Slot {
  /** Chỉ số nguyên liệu trong công thức. */
  ing: number;
  used: boolean;
  shake: number;
}

interface Arrow {
  /** 0 ←, 1 ↑, 2 →, 3 ↓. */
  dir: number;
  /** Thời điểm chuẩn (giây kể từ đầu pha khuấy). */
  at: number;
  judge: Judge | null;
  /** Thời gian kể từ lúc được chấm (để diễn hoạt bật ra). */
  jt: number;
  cued: boolean;
}

/* ------------------------------ thông số chơi ------------------------------ */

/** Chu kỳ đổi màu bong bóng (giây) của ba lần thả: nhanh dần. */
const DROP_PERIOD = [2.2, 1.95, 1.7];
/** Để quá lâu không thả đúng: tự tính trượt và đi tiếp. */
const DROP_TIMEOUT = 7;
/** Ngưỡng "độ xanh" 0..1 của bong bóng cho từng mức chấm. */
const G_PERFECT = 0.88;
const G_GREAT = 0.72;
const G_GOOD = 0.5;
const DROP_VAL: Record<Judge, number> = { perfect: 1, great: 0.8, good: 0.55, miss: 0.2 };
/** Mỗi lần bấm sai nguyên liệu trừ bấy nhiêu vào lần thả đó. */
const WRONG_PEN = 0.25;

const HEAT_PREP = 0.8;
const HEAT_TIME = 4;
/** Ở trong vạch từng này phần thời gian là đạt trọn điểm. */
const HEAT_FULL = 0.95;
const HEAT_UP = 1.8;
const HEAT_DOWN = 1.4;
const HEAT_DRAG = 2.6;
const BAND_HALF = [0.14, 0.125, 0.11];

const STIR_LEAD = 1;
const STIR_BEAT = 0.95;
const W_PERFECT = 0.06;
const W_GREAT = 0.14;
const W_GOOD = 0.28;
const STIR_VAL: Record<Judge, number> = { perfect: 1, great: 0.78, good: 0.5, miss: 0 };

const END_DUR = 1.9;
const WEIGHT = { drop: 0.35, heat: 0.3, stir: 0.35 };

/* -------------------------------- bố cục cảnh ------------------------------ */

const CX = 640;
/** Tâm miệng vạc. */
const CY = 462;
const FLOOR_Y = 566;
const SLOT_X = [450, 640, 830];
const SLOT_Y = 98;
const SLOT_W = 148;
const SLOT_H = 136;
const HERO_X = 338;
const HERO_Y = 660;
const THERMO_X = 902;
const THERMO_TOP = 292;
const THERMO_H = 296;
/** Tâm cụm mũi tên khuấy và khoảng lệch theo hướng. */
const STIR_CY = 346;
const STIR_OFF = 100;
const ARROW_R = 44;
const DIR_VEC: [number, number][] = [[-1, 0], [0, -0.78], [1, 0], [0, 0.78]];
const DIR_ROT = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];
const DIR_KEY = ["←", "↑", "→", "↓"];
const WATER = "#7fb7c4";
const MYSTERY = "#9a8fb5";
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

const isMat = (v: unknown): v is MatId => typeof v === "string" && v in MAT_BY_ID;

function signalColor(g: number) {
  if (g >= G_PERFECT) return "#6fe07a";
  if (g >= 0.6) return mix("#ffd84d", "#6fe07a", (g - 0.6) / (G_PERFECT - 0.6));
  return mix("#ff6b6b", "#ffd84d", g / 0.6);
}

export class AlchemyGame implements MiniGame {
  done = false;
  phase: Phase = "drop";
  /** Đang ở nguyên liệu thứ mấy (0..2). */
  step = 0;
  readonly ings: MatId[];
  readonly experiment: boolean;
  readonly recipe: BrewRecipe | null;
  slots: Slot[];
  dropVals: number[] = [];
  heatVals: number[] = [];
  arrows: Arrow[] = [];
  /** Mũi tên đang chờ chấm. */
  cur = 0;
  perfects = 0;
  wrongPicks = 0;
  dropT = 0;
  heat = 0;
  heatV = 0;
  /** Âm = đang chuẩn bị, ≥ 0 = đang tính giờ giữ lửa. */
  heatT = 0;
  inBand = 0;
  stirT = 0;
  /** > 0: đang chuyển cảnh, chưa nhận input. */
  wait = 0;
  private then: (() => void) | null = null;
  private t = 0;
  private phi0 = 0;
  private wrong = 0;
  private wasGreen = false;
  private bandP1 = 0;
  private bandP2 = 0;
  private holding = false;
  private fanT = 0;
  private tickT = 0;
  private endT = 0;
  private finalAcc = -1;
  private liquidK = 0;
  private stirSpin = 0;
  private stirKick = 0;
  private seen = { drop: 0, heat: 0, stir: 0 };
  private fly: { mat: MatId; x: number; y: number; t: number; judge: Judge; landed: boolean } | null = null;
  private fx = new MiniFx();
  private swing = new Swing(0.34);
  private swingAlt = false;
  private heroAnim: "cast" | "slash1" | "slash2" | "hit" = "cast";
  private lastInp: MiniInput | null = null;

  constructor(private env: MiniEnv) {
    const exp = env.options.experiment;
    let ings: MatId[] | null = null;
    this.experiment = false;
    if (Array.isArray(exp)) {
      const picked = exp.filter(isMat);
      if (picked.length >= 3) {
        ings = picked.slice(0, 3);
        this.experiment = true;
      }
    }
    this.recipe = this.experiment ? null : BREW_BY_ID[String(env.options.recipe)] ?? BREW_RECIPES[0];
    this.ings = ings ?? [...(this.recipe ?? BREW_RECIPES[0]).ingredients];
    this.slots = env.rng.shuffle([0, 1, 2]).map((ing) => ({ ing, used: false, shake: 0 }));
    this.startDrop();
  }

  /* --------------------------------- điểm --------------------------------- */

  get dropPart() {
    return this.dropVals.reduce((a, b) => a + b, 0) / 3;
  }

  get heatPart() {
    return this.heatVals.reduce((a, b) => a + b, 0) / 3;
  }

  get stirPart() {
    if (!this.arrows.length) return 0;
    return this.arrows.reduce((a, r) => a + (r.judge ? STIR_VAL[r.judge] : 0), 0) / this.arrows.length;
  }

  /** Độ chuẩn 0..100; phần chưa làm tính là trượt. */
  get accuracy() {
    if (this.finalAcc >= 0) return this.finalAcc;
    return Math.round(100 * (WEIGHT.drop * this.dropPart + WEIGHT.heat * this.heatPart + WEIGHT.stir * this.stirPart));
  }

  /* ------------------------- trạng thái cho bot / vẽ ------------------------ */

  get period() {
    return DROP_PERIOD[Math.min(2, this.step)];
  }

  /** Độ xanh 0..1 của bong bóng: 1 là đúng tâm vùng xanh. */
  greenness() {
    const phi = (this.phi0 + this.dropT / this.period) % 1;
    return 1 - Math.abs(phi - 0.5) * 2;
  }

  /** Còn bao nhiêu giây nữa tới tâm vùng xanh kế tiếp. */
  nextGreenIn() {
    const phi = (this.phi0 + this.dropT / this.period) % 1;
    return (((0.5 - phi) % 1) + 1) % 1 * this.period;
  }

  /** Ô trên kệ đang chứa nguyên liệu kế tiếp (−1 nếu không có). */
  nextSlot() {
    return this.slots.findIndex((s) => !s.used && this.ings[s.ing] === this.ings[this.step]);
  }

  bandHalf() {
    return BAND_HALF[Math.min(2, this.step)];
  }

  /** Tâm vạch nhiệt hiện tại (dịch nhẹ theo thời gian). */
  bandCenter() {
    const tt = this.heatT + HEAT_PREP;
    return clamp(0.56 + 0.14 * Math.sin(1.1 * tt + this.bandP1) + 0.055 * Math.sin(2.6 * tt + this.bandP2), 0.3, 0.8);
  }

  /** Mũi tên đang chờ: hướng và số giây tới thời điểm chuẩn (âm = đã trễ). */
  currentArrow() {
    const a = this.arrows[this.cur];
    if (this.phase !== "stir" || !a) return null;
    return { dir: a.dir, eta: a.at - this.stirT, visible: this.stirT >= a.at - STIR_LEAD };
  }

  /* --------------------------------- logic -------------------------------- */

  private after(sec: number, fn: () => void) {
    this.wait = sec;
    this.then = fn;
  }

  private startDrop() {
    this.phase = "drop";
    this.dropT = 0;
    this.wrong = 0;
    this.wasGreen = false;
    this.phi0 = this.env.rng.range(0, 0.3);
    this.seen.drop += 1;
  }

  private startHeat() {
    this.phase = "heat";
    this.heatT = -HEAT_PREP;
    this.inBand = 0;
    this.heatV = 0;
    this.bandP1 = this.env.rng.range(0, TAU);
    this.bandP2 = this.env.rng.range(0, TAU);
    this.heat = clamp01(this.bandCenter() - 0.22);
    this.tickT = 0;
    this.seen.heat += 1;
  }

  private startStir() {
    this.phase = "stir";
    this.stirT = 0;
    this.cur = 0;
    const rng = this.env.rng;
    const n = rng.int(8, 10);
    const dirs: number[] = [];
    for (let i = 0; i < n; i++) {
      let d = rng.int(0, 3);
      // không cho ba mũi tên giống nhau liên tiếp
      if (i >= 2 && dirs[i - 1] === d && dirs[i - 2] === d) d = (d + 1 + rng.int(0, 2)) % 4;
      dirs.push(d);
    }
    this.arrows = dirs.map((dir, i) => ({ dir, at: STIR_LEAD + 0.25 + i * STIR_BEAT, judge: null, jt: 0, cued: false }));
    this.seen.stir += 1;
  }

  update(dt: number, inp: MiniInput) {
    this.lastInp = inp;
    this.t += dt;
    this.fx.update(dt);
    this.swing.update(dt);
    for (const s of this.slots) s.shake = Math.max(0, s.shake - dt * 3);
    for (const a of this.arrows) if (a.judge) a.jt += dt;
    this.stirKick = Math.max(0, this.stirKick - dt * 2.2);
    this.stirSpin += dt * (0.5 + this.stirKick * 7);
    const prog = this.phase === "end" ? 1 : (this.dropVals.length + this.heatVals.length + (this.phase === "stir" ? this.cur / Math.max(1, this.arrows.length) : 0)) / 7;
    this.liquidK += (prog - this.liquidK) * Math.min(1, dt * 2.5);
    this.stepFly(dt);
    if (this.done) return;
    if (this.phase === "end") {
      this.endT += dt;
      if (this.endT >= END_DUR) this.done = true;
      return;
    }
    if (this.wait > 0) {
      this.wait -= dt;
      this.holding = false;
      if (this.wait <= 0) {
        const fn = this.then;
        this.then = null;
        this.wait = 0;
        fn?.();
      }
      return;
    }
    if (this.phase === "drop") this.updateDrop(dt, inp);
    else if (this.phase === "heat") this.updateHeat(dt, inp);
    else this.updateStir(dt, inp);
  }

  private stepFly(dt: number) {
    const f = this.fly;
    if (!f) return;
    f.t += dt / 0.42;
    if (f.t >= 1 && !f.landed) {
      f.landed = true;
      const c = this.liquid();
      this.env.sfx("splash", f.judge === "miss" ? 0.45 : 0.75);
      this.fx.burst(CX, CY - 6, { n: f.judge === "perfect" ? 18 : 10, kind: "drop", color: [c, lighten(c, 0.5)], speed: 330, angle: -Math.PI / 2, spread: 1.7, gravity: 900, r: 7 });
      this.fx.ring(CX, CY, lighten(c, 0.6), 30, 150, 0.4, 6);
      judgePop(this.fx, CX, CY - 150, f.judge);
      if (f.judge === "perfect") {
        this.fx.flash("#eaffd0", 0.18);
        this.env.sfx("crit", 0.5);
        this.env.note(12 + this.step * 2, 0.22, 0.12);
      } else if (f.judge === "miss") this.env.sfx("thud", 0.5);
      else this.env.note(7 + this.step * 2, 0.16, 0.09);
    }
    if (f.t >= 1.2) this.fly = null;
  }

  private slotAt(x: number, y: number) {
    for (let k = 0; k < 3; k++) if (inRect(x, y, SLOT_X[k] - SLOT_W / 2, SLOT_Y, SLOT_W, SLOT_H + 26)) return k;
    return -1;
  }

  private updateDrop(dt: number, inp: MiniInput) {
    this.dropT += dt;
    const g = this.greenness();
    const green = g >= G_PERFECT;
    // tiếng "tinh" khi bong bóng vừa chuyển xanh: báo hiệu bằng cả âm thanh
    if (green && !this.wasGreen) this.env.note(4 + this.step * 2, 0.08, 0.06);
    this.wasGreen = green;
    let pick = -1;
    if (inp.num >= 1 && inp.num <= 3) pick = inp.num - 1;
    if (inp.downP) {
      const k = this.slotAt(inp.mx, inp.my);
      if (k >= 0) pick = k;
    }
    if (pick >= 0 && !this.slots[pick].used) this.pickSlot(pick, g);
    else if (this.dropT >= DROP_TIMEOUT) {
      // để quá lâu: nguyên liệu tự rơi vào vạc, tính trượt
      const k = this.nextSlot();
      this.fx.text(CX, CY - 190, "Quá lâu!", K.miss, 26);
      this.resolveDrop(k, "miss", 0);
    }
  }

  private pickSlot(k: number, g: number) {
    const s = this.slots[k];
    if (this.ings[s.ing] !== this.ings[this.step]) {
      // sai nguyên liệu: nổ khói nhỏ, bị trừ điểm lần thả này nhưng vẫn được thử lại
      this.wrong += 1;
      this.wrongPicks += 1;
      s.shake = 1;
      this.env.sfx("fail", 0.5);
      this.env.sfx("pop", 0.6);
      this.fx.burst(CX, CY - 20, { n: 12, kind: "smoke", color: ["#5a4a66", "#8a7a94"], speed: 190, angle: -Math.PI / 2, spread: 2.2, gravity: -160, r: 20, life: 0.8 });
      this.fx.text(SLOT_X[k], SLOT_Y + SLOT_H + 46, "Sai nguyên liệu!", K.miss, 22);
      this.fx.shake(7, 0.22);
      this.heroAnim = "hit";
      this.swing.start();
      return;
    }
    const j: Judge = g >= G_PERFECT ? "perfect" : g >= G_GREAT ? "great" : g >= G_GOOD ? "good" : "miss";
    this.resolveDrop(k, j, Math.max(0, DROP_VAL[j] - this.wrong * WRONG_PEN));
  }

  private resolveDrop(k: number, j: Judge, val: number) {
    const s = this.slots[k];
    if (s) {
      s.used = true;
      this.fly = { mat: this.ings[s.ing], x: SLOT_X[k], y: SLOT_Y + 58, t: 0, judge: j, landed: false };
    }
    this.dropVals.push(val);
    if (j === "perfect") this.perfects += 1;
    this.env.sfx("whoosh", 0.4);
    this.heroAnim = "cast";
    this.swing.start();
    this.after(0.95, () => this.startHeat());
  }

  private updateHeat(dt: number, inp: MiniInput) {
    this.holding = inp.action;
    this.heatV += (this.holding ? HEAT_UP : -HEAT_DOWN) * dt;
    this.heatV *= Math.exp(-HEAT_DRAG * dt);
    this.heat += this.heatV * dt;
    if (this.heat <= 0) {
      this.heat = 0;
      this.heatV = Math.max(0, this.heatV);
    } else if (this.heat >= 1) {
      this.heat = 1;
      this.heatV = Math.min(0, this.heatV);
    }
    this.heatT += dt;
    if (this.holding) {
      this.fanT -= dt;
      if (this.fanT <= 0) {
        this.fanT = 0.3;
        this.env.sfx("whoosh", 0.22);
        this.fx.burst(CX + (Math.random() - 0.5) * 150, CY + 196, { n: 3, kind: "spark", color: ["#ffd98a", "#ff9a4a"], speed: 170, angle: -Math.PI / 2, spread: 1.3, gravity: -120, r: 5, life: 0.6 });
      }
    } else this.fanT = 0;
    if (this.heatT < 0) return;
    if (this.inside()) {
      this.inBand += dt;
      this.tickT -= dt;
      if (this.tickT <= 0) {
        this.tickT = 0.5;
        this.env.note(SCALE[Math.min(9, Math.floor(this.heatT * 2))] - 5, 0.07, 0.05);
      }
    } else this.tickT = 0;
    if (this.heatT >= HEAT_TIME) this.endHeat();
  }

  inside() {
    return Math.abs(this.heat - this.bandCenter()) <= this.bandHalf();
  }

  private heatValue() {
    return clamp01(this.inBand / HEAT_TIME / HEAT_FULL);
  }

  private endHeat() {
    const v = this.heatValue();
    this.heatVals.push(v);
    const j: Judge = v >= 0.97 ? "perfect" : v >= 0.8 ? "great" : v >= 0.5 ? "good" : "miss";
    if (j === "perfect") this.perfects += 1;
    judgePop(this.fx, THERMO_X, THERMO_TOP - 40, j);
    this.fx.text(THERMO_X, THERMO_TOP - 8, `Lửa chuẩn ${Math.round(v * 100)}%`, JUDGE_COLOR[j], 20, 1.1);
    this.env.sfx(j === "miss" ? "thud" : "clink", 0.6);
    this.holding = false;
    this.step += 1;
    this.after(0.8, () => (this.step < 3 ? this.startDrop() : this.startStir()));
  }

  private updateStir(dt: number, inp: MiniInput) {
    this.stirT += dt;
    for (const a of this.arrows) {
      if (!a.cued && this.stirT >= a.at - STIR_LEAD) {
        a.cued = true;
        this.env.note(-12, 0.06, 0.05);
      }
    }
    const a = this.arrows[this.cur];
    if (!a) return;
    const d = this.stirT - a.at;
    const dir = inp.leftP ? 0 : inp.upKeyP ? 1 : inp.rightKeyP ? 2 : inp.downKeyP ? 3 : -1;
    if (dir >= 0 && d >= -STIR_LEAD) {
      const ad = Math.abs(d);
      if (dir !== a.dir) this.judgeArrow(a, "miss", "Sai hướng!");
      else if (ad <= W_PERFECT) this.judgeArrow(a, "perfect");
      else if (ad <= W_GREAT) this.judgeArrow(a, "great");
      else if (ad <= W_GOOD) this.judgeArrow(a, "good");
      else this.judgeArrow(a, "miss", "Sớm quá!");
    } else if (d > W_GOOD) this.judgeArrow(a, "miss", "Trễ!");
  }

  private arrowPos(dir: number): [number, number] {
    return [CX + DIR_VEC[dir][0] * STIR_OFF, STIR_CY + DIR_VEC[dir][1] * STIR_OFF];
  }

  private judgeArrow(a: Arrow, j: Judge, why?: string) {
    a.judge = j;
    a.jt = 0;
    const [x, y] = this.arrowPos(a.dir);
    const i = this.cur;
    this.cur += 1;
    if (j === "miss") {
      this.fx.text(x, y - 62, why ?? "TRƯỢT", K.miss, 22);
      this.env.sfx("thud", 0.55);
      this.fx.shake(5, 0.16);
      this.heroAnim = "hit";
      this.swing.start();
    } else {
      judgePop(this.fx, x, y - 66, j);
      if (j === "perfect") this.perfects += 1;
      this.env.note(SCALE[Math.min(9, i)] + (j === "perfect" ? 0 : -12), 0.14, 0.12);
      this.env.sfx(j === "perfect" ? "clink" : "pop", 0.5);
      this.stirKick = 1;
      const c = this.liquid();
      this.fx.burst(CX + DIR_VEC[a.dir][0] * 90, CY - 4, { n: 6, kind: "drop", color: [c, lighten(c, 0.5)], speed: 240, angle: -Math.PI / 2, spread: 1.4, gravity: 800, r: 6 });
      this.swingAlt = !this.swingAlt;
      this.heroAnim = this.swingAlt ? "slash1" : "slash2";
      this.swing.start();
    }
    if (this.cur >= this.arrows.length) this.after(0.7, () => this.finish());
  }

  private finish() {
    if (this.phase === "end") return;
    this.finalAcc = this.accuracy;
    this.phase = "end";
    this.endT = 0;
    const q = brewQuality(this.finalAcc);
    if (q < 0) {
      this.env.sfx("fail", 0.8);
      this.env.sfx("explode", 0.5);
      this.fx.burst(CX, CY - 20, { n: 26, kind: "smoke", color: ["#2f2a36", "#4b4654", "#6a6478"], speed: 300, angle: -Math.PI / 2, spread: 2.4, gravity: -220, r: 34, life: 1.4 });
      this.fx.shake(12, 0.4);
    } else {
      this.env.sfx(q >= 2 ? "fanfare" : "upgrade", 0.8);
      const c = this.productColor();
      this.fx.burst(CX, CY - 40, { n: 24 + q * 10, kind: "spark", color: [c, "#ffffff", K.goldLight], speed: 460, gravity: 240, r: 10, life: 1.1 });
      this.fx.ring(CX, CY - 20, lighten(c, 0.5), 40, 260, 0.6, 8);
      this.fx.flash(lighten(c, 0.6), 0.3);
    }
  }

  /** Kết thúc sớm: phần chưa làm tính trượt, chốt ngay. */
  finishEarly() {
    if (this.done) return;
    if (this.phase === "heat" && this.heatT > 0 && this.wait <= 0 && this.heatVals.length < 3) this.heatVals.push(this.heatValue());
    this.finalAcc = this.accuracy;
    this.phase = "end";
    this.wait = 0;
    this.then = null;
    this.done = true;
  }

  outcome(): MiniOutcome {
    const acc = this.accuracy;
    const q = brewQuality(acc);
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    return {
      score: acc,
      success: acc >= 40,
      stats: [
        { label: "Thả nguyên liệu", value: pct(this.dropPart) },
        { label: "Giữ lửa", value: pct(this.heatPart) },
        { label: "Khuấy", value: pct(this.stirPart) },
        { label: "Lần Hoàn Hảo", value: String(this.perfects) },
        { label: "Chất lượng", value: q < 0 ? "Hỏng mẻ" : BREW_QUALITY[q] },
      ],
      detail: {
        accuracy: acc, quality: q, drop: Math.round(this.dropPart * 100), heat: Math.round(this.heatPart * 100),
        stir: Math.round(this.stirPart * 100), perfects: this.perfects, wrongPicks: this.wrongPicks,
        experiment: this.experiment, recipe: this.recipe?.id ?? null,
      },
    };
  }

  /* ---------------------------------- màu --------------------------------- */

  private productColor() {
    return this.experiment ? MYSTERY : this.recipe?.color ?? MYSTERY;
  }

  /** Màu nước trong vạc: chuyển dần về màu sản phẩm; hỏng mẻ thì xám đen. */
  private liquid() {
    if (this.phase === "end" && brewQuality(this.accuracy) < 0) return mix(WATER, "#3a3440", clamp01(this.endT * 3));
    return mix(WATER, this.productColor(), clamp01(0.12 + this.liquidK * 0.88));
  }

  /* ---------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    const liquid = this.liquid();
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintRoom(ctx, view, time);
    this.drawShelf(ctx, time);
    this.drawFire(ctx, time, false);
    this.drawCauldron(ctx, time, liquid);
    this.drawFire(ctx, time, true);
    this.drawHeroChar(ctx, time);
    if (this.phase === "drop" && this.wait <= 0) this.drawSignal(ctx, time);
    if (this.phase === "heat") this.drawThermo(ctx, time);
    if (this.phase === "stir") this.drawArrows(ctx);
    this.drawFly(ctx, time);
    if (this.phase === "end") this.drawProduct(ctx, time);
    fx.draw(ctx);
    ctx.restore();
    this.drawHud(ctx, view, time);
    paintVignette(ctx, view, 0.42);
    fx.drawFlash(ctx, view);
  }

  private paintRoom(ctx: Ctx, view: MiniView, time: number) {
    paintSky(ctx, view, [[0, "#2c1b31"], [0.55, "#4f2f3f"], [1, "#6b4146"]], view.top, FLOOR_Y);
    // tường đá xếp so le
    ctx.fillStyle = "rgba(255,220,190,0.05)";
    const x0 = Math.floor(view.left / 104) * 104 - 104;
    for (let y = FLOOR_Y - 48, row = 0; y > view.top - 48; y -= 48, row++) {
      for (let x = x0 + (row % 2) * 52; x < view.right; x += 104) {
        roundRectPath(ctx, x + 4, y + 4, 96, 40, 9);
        ctx.fill();
      }
    }
    this.paintWindow(ctx, time);
    this.paintShelves(ctx, time);
    // sàn gỗ
    paintGround(ctx, view, FLOOR_Y, "#9a6648", "#583630", "#bd8459");
    ctx.strokeStyle = "rgba(60,30,30,0.28)";
    ctx.lineWidth = 3;
    for (const [y, off] of [[FLOOR_Y + 36, 0], [FLOOR_Y + 84, 90], [FLOOR_Y + 140, 30]] as const) {
      ctx.beginPath();
      ctx.moveTo(view.left, y);
      ctx.lineTo(view.right, y);
      ctx.stroke();
      for (let x = Math.floor(view.left / 230) * 230 + off; x < view.right; x += 230) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + (y > FLOOR_Y + 100 ? 200 : 48));
        ctx.stroke();
      }
    }
    // ánh trăng hắt xuống sàn
    ctx.fillStyle = "rgba(190,210,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(92, 392);
    ctx.lineTo(232, 392);
    ctx.lineTo(430, Math.max(view.bottom, STAGE_H));
    ctx.lineTo(120, Math.max(view.bottom, STAGE_H));
    ctx.closePath();
    ctx.fill();
    // thảm tròn dưới vạc
    ellipsePath(ctx, CX, CY + 190, 318, 46);
    ink(ctx, "#7c4a68", 4);
    ellipsePath(ctx, CX, CY + 190, 276, 36);
    ctx.strokeStyle = "#f2c14e";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 12]);
    ctx.stroke();
    ctx.setLineDash([]);
    // ánh lửa ấm hắt lên tường quanh vạc
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, CX, CY + 150, 420, "#ff9a4a", 0.2 + Math.sin(time * 9) * 0.02 + this.heat * 0.08);
    ctx.restore();
  }

  private paintWindow(ctx: Ctx, time: number) {
    const arch = (inset: number) => {
      ctx.beginPath();
      ctx.moveTo(78 + inset, 392 - inset);
      ctx.lineTo(78 + inset, 226);
      ctx.arc(162, 226, 84 - inset, Math.PI, 0);
      ctx.lineTo(246 - inset, 392 - inset);
      ctx.closePath();
    };
    arch(0);
    ink(ctx, "#8a5a3c", 5);
    ctx.save();
    arch(13);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 140, 0, 392);
    g.addColorStop(0, "#161d48");
    g.addColorStop(1, "#414a8a");
    ctx.fillStyle = g;
    ctx.fillRect(70, 130, 190, 270);
    for (let i = 0; i < 9; i++) {
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * (0.8 + hash(i) * 1.4) + i));
      ctx.globalAlpha = tw;
      sparkle(ctx, 98 + hash(i * 3.1) * 130, 160 + hash(i * 7.3) * 150, 2.5 + hash(i + 4) * 3, "#ffffff", 0);
    }
    ctx.globalAlpha = 1;
    paintMoon(ctx, 196, 214, 27);
    ctx.fillStyle = "#2b2f5e";
    ellipsePath(ctx, 120, 400, 70, 30);
    ctx.fill();
    ellipsePath(ctx, 210, 404, 60, 26);
    ctx.fill();
    ctx.restore();
    arch(13);
    ink(ctx, null, 4);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(162, 150);
    ctx.lineTo(162, 380);
    ctx.moveTo(92, 290);
    ctx.lineTo(232, 290);
    ctx.stroke();
    ctx.strokeStyle = "#a8703f";
    ctx.lineWidth = 5;
    ctx.stroke();
    roundRectPath(ctx, 62, 386, 200, 18, 7);
    ink(ctx, "#a8703f", 4);
    // chậu thảo dược + nến trên bệ cửa
    roundRectPath(ctx, 86, 362, 34, 26, 6);
    ink(ctx, "#d98a55", 3);
    for (const [dx, rot] of [[-9, -0.6], [0, 0], [9, 0.6]] as const) {
      ctx.save();
      ctx.translate(103 + dx, 362);
      ctx.rotate(rot + Math.sin(time * 1.6 + dx) * 0.06);
      ellipsePath(ctx, 0, -13, 5.5, 13);
      ink(ctx, "#6fc46a", 2.4);
      ctx.restore();
    }
    this.candle(ctx, 232, 386, time, 1);
  }

  private candle(ctx: Ctx, x: number, y: number, time: number, seed: number) {
    const fl = Math.sin(time * 13 + seed * 5) * 0.5 + Math.sin(time * 7.3 + seed) * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y - 44, 60 + fl * 5, "#ffc66a", 0.5);
    ctx.restore();
    roundRectPath(ctx, x - 8, y - 32, 16, 32, 4);
    ink(ctx, "#fff0cf", 3);
    ctx.fillStyle = "#f2d8a8";
    ctx.fillRect(x - 6, y - 26, 4, 22);
    ctx.beginPath();
    ctx.moveTo(x, y - 34);
    ctx.quadraticCurveTo(x - 6.5, y - 42, x + fl * 1.6, y - 55);
    ctx.quadraticCurveTo(x + 6.5, y - 42, x, y - 34);
    ctx.closePath();
    ink(ctx, "#ffb347", 2);
    ellipsePath(ctx, x, y - 40, 2.4, 4);
    ctx.fillStyle = "#fff6c9";
    ctx.fill();
  }

  private jar(ctx: Ctx, x: number, baseY: number, w: number, h: number, color: string, time: number, round = false) {
    const body = () => {
      if (round) ellipsePath(ctx, x, baseY - h * 0.5, w * 0.5, h * 0.5);
      else roundRectPath(ctx, x - w / 2, baseY - h, w, h, w * 0.3);
    };
    roundRectPath(ctx, x - w * 0.2, baseY - h - 10, w * 0.4, 14, 3);
    ink(ctx, "rgba(214,236,250,0.6)", 2.6);
    roundRectPath(ctx, x - w * 0.24, baseY - h - 18, w * 0.48, 10, 3);
    ink(ctx, "#c9a06a", 2.4);
    body();
    ink(ctx, "rgba(214,236,250,0.42)", 3);
    ctx.save();
    body();
    ctx.clip();
    ctx.fillStyle = color;
    const lv = baseY - h * (0.58 + Math.sin(time * 1.3 + x) * 0.02);
    ctx.fillRect(x - w, lv, w * 2, h);
    ctx.fillStyle = lighten(color, 0.45);
    ctx.fillRect(x - w, lv, w * 2, 3);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    roundRectPath(ctx, x - w * 0.34, baseY - h * 0.86, w * 0.13, h * 0.5, 2);
    ctx.fill();
    body();
    ink(ctx, null, 3);
  }

  private paintShelves(ctx: Ctx, time: number) {
    const sx = 992;
    const sw = 246;
    for (const y of [240, 380]) {
      roundRectPath(ctx, sx, y, sw, 16, 6);
      ink(ctx, "#a8703f", 4);
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(sx + 8, y + 3, sw - 16, 3);
      for (const bx of [sx + 26, sx + sw - 26]) {
        ctx.beginPath();
        ctx.moveTo(bx - 8, y + 16);
        ctx.lineTo(bx + 8, y + 16);
        ctx.lineTo(bx, y + 40);
        ctx.closePath();
        ink(ctx, "#8a5a3c", 3);
      }
    }
    // kệ trên: lọ thuỷ tinh + chồng sách
    this.jar(ctx, sx + 34, 240, 36, 54, "#ff8fb0", time);
    this.jar(ctx, sx + 80, 240, 30, 40, "#8fe08a", time);
    this.jar(ctx, sx + 126, 240, 42, 62, "#7ec8ff", time);
    const books: [number, number, string][] = [[16, 56, "#c9584f"], [14, 48, "#5b8fd0"], [18, 62, "#6fae6a"], [13, 52, "#e0b266"]];
    let bx = sx + 162;
    for (const [w, h, c] of books) {
      roundRectPath(ctx, bx, 240 - h, w, h, 3);
      ink(ctx, c, 3);
      ctx.fillStyle = "rgba(255,240,200,0.75)";
      ctx.fillRect(bx + 2, 240 - h + 8, w - 4, 4);
      ctx.fillRect(bx + 2, 240 - 14, w - 4, 3);
      bx += w + 2;
    }
    // kệ dưới: bình cầu, nến, lọ vàng, cối giã
    this.jar(ctx, sx + 40, 380, 56, 56, "#b48cff", time, true);
    this.candle(ctx, sx + 98, 380, time, 2);
    this.jar(ctx, sx + 142, 380, 34, 46, "#f2c14e", time);
    ctx.beginPath();
    ctx.moveTo(sx + 176, 352);
    ctx.lineTo(sx + 228, 352);
    ctx.quadraticCurveTo(sx + 226, 380, sx + 202, 380);
    ctx.quadraticCurveTo(sx + 178, 380, sx + 176, 352);
    ctx.closePath();
    ink(ctx, "#b8b2a8", 3.4);
    ctx.save();
    ctx.translate(sx + 210, 352);
    ctx.rotate(0.5);
    roundRectPath(ctx, -4, -30, 8, 34, 4);
    ink(ctx, "#e2ddd4", 3);
    ctx.restore();
  }

  /** Kệ treo bày ba nguyên liệu theo thứ tự xáo trộn, mỗi đĩa có nhãn phím 1/2/3. */
  private drawShelf(ctx: Ctx, time: number) {
    const inp = this.lastInp;
    const active = this.phase === "drop" && this.wait <= 0;
    // dây treo + thanh gỗ
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 5;
    for (const x of [352, 928]) {
      ctx.beginPath();
      ctx.moveTo(x, SLOT_Y - 110);
      ctx.lineTo(x, SLOT_Y + SLOT_H - 6);
      ctx.stroke();
    }
    roundRectPath(ctx, 330, SLOT_Y + SLOT_H - 12, 620, 20, 8);
    ink(ctx, "#a8703f", 4);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(340, SLOT_Y + SLOT_H - 8, 600, 3);
    for (let k = 0; k < 3; k++) {
      const s = this.slots[k];
      const x = SLOT_X[k] + Math.sin(s.shake * 30) * s.shake * 9;
      const hover = active && !s.used && !!inp && inRect(inp.mx, inp.my, SLOT_X[k] - SLOT_W / 2, SLOT_Y, SLOT_W, SLOT_H + 26);
      const y = SLOT_Y + (hover ? -5 : 0);
      // đĩa đã thả thì để trống kệ
      if (s.used) continue;
      const mat = this.ings[s.ing];
      const name = MAT_BY_ID[mat].name;
      panel(ctx, x - SLOT_W / 2 + 8, y, SLOT_W - 16, SLOT_H - 22, { fill: s.shake > 0 ? "#ffd9d2" : hover ? "#fffdf2" : K.cream, r: 20, shadow: hover ? 9 : 5 });
      drawIngredient(ctx, mat, x, y + 50 + Math.sin(time * 2.2 + k) * 2.5, 1.5, time + k);
      label(ctx, name, x, y + 97, { size: name.length > 15 ? 11.5 : 13.5, color: OUTLINE, lw: 0, weight: 700 });
      ctx.globalAlpha = active ? 1 : 0.4;
      keycap(ctx, x - 15, SLOT_Y + SLOT_H + 26, String(k + 1), 30);
      ctx.globalAlpha = 1;
    }
  }

  private drawFire(ctx: Ctx, time: number, front: boolean) {
    const power = this.phase === "heat" ? 0.55 + this.heat * 0.9 : this.phase === "end" ? 0.45 : 0.7;
    const baseY = CY + 204;
    if (!front) {
      // củi
      for (const [x, rot] of [[-70, 0.12], [64, -0.14], [0, 0.02]] as const) {
        ctx.save();
        ctx.translate(CX + x, baseY - 4);
        ctx.rotate(rot);
        roundRectPath(ctx, -74, -11, 148, 22, 11);
        ink(ctx, "#8a5a3c", 4);
        ellipsePath(ctx, 68, 0, 7, 9);
        ink(ctx, "#e0b98a", 2.4);
        ctx.restore();
      }
    }
    const flames: [number, number][] = front ? [[-34, 0.62], [30, 0.7], [0, 0.5]] : [[-150, 1], [-104, 0.8], [104, 0.85], [152, 1.05], [-196, 0.6], [198, 0.62]];
    flames.forEach(([dx, k], i) => {
      const fl = 0.86 + 0.14 * Math.sin(time * (9 + i * 1.7) + i * 2.3);
      const h = 96 * k * power * fl;
      const w = 30 * k * (0.8 + power * 0.3);
      const x = CX + dx;
      const sway = Math.sin(time * 6 + i) * w * 0.3;
      const shape = (s: number) => {
        ctx.beginPath();
        ctx.moveTo(x - w * s, baseY);
        ctx.bezierCurveTo(x - w * 1.3 * s, baseY - h * 0.45 * s, x - w * 0.3 * s + sway, baseY - h * 0.7 * s, x + sway * 1.4, baseY - h * s);
        ctx.bezierCurveTo(x + w * 0.4 * s + sway, baseY - h * 0.66 * s, x + w * 1.3 * s, baseY - h * 0.4 * s, x + w * s, baseY);
        ctx.closePath();
      };
      shape(1);
      ink(ctx, "#ff7a3d", 3.4);
      shape(0.66);
      ctx.fillStyle = "#ffc24d";
      ctx.fill();
      shape(0.36);
      ctx.fillStyle = "#fff3b0";
      ctx.fill();
    });
  }

  private drawCauldron(ctx: Ctx, time: number, liquid: string) {
    const iron = "#4d4860";
    // chân vạc
    for (const dx of [-98, 0, 98]) {
      roundRectPath(ctx, CX + dx - 15, CY + 174, 30, 30, 8);
      ink(ctx, darken(iron, 0.2), 4);
    }
    // quai
    ctx.lineCap = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(CX + s * 186, CY + 46, 16, 26, 0, 0, TAU);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.strokeStyle = "#7a748c";
      ctx.lineWidth = 7;
      ctx.stroke();
    }
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(CX - 152, CY + 4);
      ctx.bezierCurveTo(CX - 224, CY + 62, CX - 196, CY + 178, CX - 76, CY + 188);
      ctx.lineTo(CX + 76, CY + 188);
      ctx.bezierCurveTo(CX + 196, CY + 178, CX + 224, CY + 62, CX + 152, CY + 4);
      ctx.closePath();
    };
    body();
    ink(ctx, iron, 5);
    ctx.save();
    body();
    ctx.clip();
    ctx.fillStyle = "rgba(24,12,34,0.34)";
    ellipsePath(ctx, CX + 30, CY + 196, 210, 60);
    ctx.fill();
    ctx.fillStyle = `rgba(255,150,70,${0.2 + this.heat * 0.2})`;
    ellipsePath(ctx, CX, CY + 204, 170, 44);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ellipsePath(ctx, CX - 132, CY + 84, 22, 66, 0.22);
    ctx.fill();
    // đai sắt + đinh tán
    ctx.strokeStyle = "rgba(30,16,40,0.4)";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.ellipse(CX, CY + 20, 200, 44, 0, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.fillStyle = "#8a849c";
    for (let i = 0; i < 9; i++) {
      const a = 0.25 + (i / 8) * (Math.PI - 0.5);
      ellipsePath(ctx, CX + Math.cos(a) * 196, CY + 20 + Math.sin(a) * 44, 4.4, 4.4);
      ctx.fill();
    }
    ctx.restore();
    body();
    ink(ctx, null, 5);
    // miệng vạc + mặt nước
    ellipsePath(ctx, CX, CY, 168, 43);
    ink(ctx, "#6d6780", 5);
    ellipsePath(ctx, CX, CY + 3, 148, 33);
    ink(ctx, liquid, 4);
    ctx.save();
    ellipsePath(ctx, CX, CY + 3, 148, 33);
    ctx.clip();
    ctx.fillStyle = alpha(darken(liquid, 0.3), 0.5);
    ellipsePath(ctx, CX, CY + 30, 150, 22);
    ctx.fill();
    ctx.fillStyle = alpha(lighten(liquid, 0.6), 0.7);
    ellipsePath(ctx, CX - 50, CY - 12, 60, 8, -0.08);
    ctx.fill();
    // xoáy nước: quay nhanh hơn sau mỗi nhịp khuấy trúng
    ctx.strokeStyle = alpha(lighten(liquid, 0.7), 0.75);
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = this.stirSpin + i * (TAU / 3);
      ctx.beginPath();
      ctx.ellipse(CX, CY + 4, 96 - i * 26, 21 - i * 5.6, 0, a, a + 1.5);
      ctx.stroke();
    }
    ctx.restore();
    // bong bóng sôi sùng sục
    const boil = this.phase === "heat" ? 0.6 + this.heat : this.phase === "end" ? 0.4 : 0.75;
    const sig = this.phase === "drop" && this.wait <= 0 ? signalColor(this.greenness()) : null;
    for (let i = 0; i < 11; i++) {
      const u = (time * (0.5 + hash(i) * 0.7) * boil + hash(i * 3.7)) % 1;
      const bx = CX + (hash(i * 5.3) - 0.5) * 240;
      const by = CY + 4 + (hash(i * 9.1) - 0.5) * 34;
      const r = (5 + hash(i + 2) * 11) * Math.min(1, u * 1.6);
      if (u > 0.9) {
        ctx.beginPath();
        ctx.arc(bx, by - 5, r * (1 + (u - 0.9) * 8), 0, TAU);
        ctx.strokeStyle = alpha("#ffffff", (1 - u) * 6);
        ctx.lineWidth = 2;
        ctx.stroke();
        continue;
      }
      ellipsePath(ctx, bx, by - r * 0.5, r, r * 0.92);
      ink(ctx, sig ? mix(lighten(liquid, 0.45), sig, 0.45) : lighten(liquid, 0.45), 2.2);
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ellipsePath(ctx, bx - r * 0.3, by - r * 0.75, r * 0.26, r * 0.2);
      ctx.fill();
    }
    // hơi nước + ánh sáng hắt lên
    for (let i = 0; i < 7; i++) {
      const u = (time * 0.2 + i / 7) % 1;
      ctx.fillStyle = alpha(lighten(liquid, 0.75), (1 - u) * u * 0.55);
      ellipsePath(ctx, CX + Math.sin(i * 2.4 + time * 0.7) * (30 + u * 70), CY - 26 - u * 250, 24 + u * 48, 20 + u * 38);
      ctx.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, CX, CY - 40, 300, liquid, 0.3 + Math.sin(time * 3) * 0.03, 0.7);
    ctx.restore();
  }

  private drawHeroChar(ctx: Ctx, time: number) {
    const q = this.phase === "end" ? brewQuality(this.accuracy) : 0;
    const base = { scale: 2.5, angle: 0.3, time, tool: "ladle" as const };
    if (this.phase === "end") {
      drawHero(ctx, this.env, HERO_X, HERO_Y, q < 0 ? { ...base, anim: "hit", u: clamp01(this.endT / 0.5), face: "hurt" } : { ...base, anim: "victory", u: clamp01(this.endT / 1.2), face: "happy" });
    } else if (this.swing.active) {
      drawHero(ctx, this.env, HERO_X, HERO_Y, { ...base, anim: this.heroAnim, u: this.swing.u, face: this.heroAnim === "hit" ? "hurt" : undefined });
    } else if (this.phase === "heat" && this.holding) {
      // quạt lửa: vung tay đều theo nhịp
      drawHero(ctx, this.env, HERO_X, HERO_Y, { ...base, anim: "cast", u: (time * 2.4) % 1, face: "focus" });
    } else drawHero(ctx, this.env, HERO_X, HERO_Y, { ...base, anim: "idle" });
  }

  /** Bong bóng tín hiệu: phình to dần, chuyển đỏ → vàng → xanh rồi xẹp lại. */
  private drawSignal(ctx: Ctx, time: number) {
    const g = this.greenness();
    const col = signalColor(g);
    const r = 22 + 36 * smooth(g);
    const x = CX;
    const y = CY - 30 - smooth(g) * 26;
    const green = g >= G_PERFECT;
    // vòng nhịp co lại về viền bong bóng khi tới lúc xanh
    ctx.beginPath();
    ctx.arc(x, y, 62, 0, TAU);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 62 + (1 - g) * 70, 0, TAU);
    ctx.strokeStyle = alpha(col, 0.9);
    ctx.lineWidth = 6;
    ctx.stroke();
    ellipsePath(ctx, x, y, r, r * 0.96);
    ink(ctx, alpha(col, 0.86), 4.5);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ellipsePath(ctx, x - r * 0.36, y - r * 0.42, r * 0.24, r * 0.16, -0.6);
    ctx.fill();
    if (green) {
      for (let i = 0; i < 5; i++) {
        const a = time * 3 + i * (TAU / 5);
        sparkle(ctx, x + Math.cos(a) * (r + 22), y + Math.sin(a) * (r + 18), 7 + Math.sin(time * 14 + i) * 3, "#eaffd0", a);
      }
      label(ctx, "THẢ!", x, y - r - 30, { size: 30, color: "#b6f0a0" });
    }
  }

  private drawThermo(ctx: Ctx, time: number) {
    const x = THERMO_X;
    const yAt = (h: number) => THERMO_TOP + THERMO_H * (1 - h);
    const c = this.bandCenter();
    const half = this.bandHalf();
    const inside = this.inside();
    const prep = this.heatT < 0;
    darkPanel(ctx, x - 58, THERMO_TOP - 58, 116, THERMO_H + 126, 22);
    label(ctx, "NHIỆT", x, THERMO_TOP - 34, { size: 17, color: "#f3dcc0", lw: 0, weight: 700 });
    roundRectPath(ctx, x - 21, THERMO_TOP - 8, 42, THERMO_H + 16, 21);
    ink(ctx, "#3a2a36", 4);
    // cột nhiệt
    ctx.save();
    roundRectPath(ctx, x - 17, THERMO_TOP - 4, 34, THERMO_H + 8, 17);
    ctx.clip();
    const g = ctx.createLinearGradient(0, yAt(0), 0, yAt(1));
    g.addColorStop(0, "#ffb347");
    g.addColorStop(1, "#ff5a4a");
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x - 17, yAt(this.heat), 34, THERMO_H);
    ctx.globalAlpha = 1;
    // vạch chuẩn
    ctx.fillStyle = inside ? "rgba(140,240,150,0.85)" : "rgba(255,229,138,0.7)";
    ctx.fillRect(x - 17, yAt(c + half), 34, yAt(c - half) - yAt(c + half));
    ctx.restore();
    ctx.strokeStyle = inside ? "#eaffd0" : K.goldLight;
    ctx.lineWidth = 3;
    for (const hy of [yAt(c + half), yAt(c - half)]) {
      ctx.beginPath();
      ctx.moveTo(x - 26, hy);
      ctx.lineTo(x + 26, hy);
      ctx.stroke();
    }
    // kim nhiệt
    const ny = yAt(this.heat);
    ctx.beginPath();
    ctx.moveTo(x - 46, ny - 13);
    ctx.lineTo(x - 22, ny);
    ctx.lineTo(x - 46, ny + 13);
    ctx.closePath();
    ink(ctx, inside ? "#8cf096" : "#ff8a6a", 3.4);
    ctx.beginPath();
    ctx.moveTo(x - 22, ny);
    ctx.lineTo(x + 24, ny);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();
    if (inside && !prep) sparkle(ctx, x + 38, ny, 8 + Math.sin(time * 12) * 3, "#eaffd0", time * 3);
    // tiến độ giữ lửa
    meter(ctx, x - 42, THERMO_TOP + THERMO_H + 30, 84, 12, prep ? 0 : this.heatT / HEAT_TIME, { color: inside ? K.green : K.gold });
    label(ctx, prep ? "Chuẩn bị…" : `${Math.round(this.heatValue() * 100)}%`, x, THERMO_TOP + THERMO_H + 54, { size: 16, color: prep ? K.goldLight : K.cream, lw: 3.4 });
    if (this.holding) {
      // luồng gió quạt về phía lửa
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const u = (time * 2.2 + i / 3) % 1;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.7;
        ctx.beginPath();
        ctx.moveTo(HERO_X + 60 + u * 90, CY + 150 + i * 16);
        ctx.quadraticCurveTo(HERO_X + 90 + u * 90, CY + 142 + i * 16, HERO_X + 120 + u * 90, CY + 152 + i * 16);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  private arrowGlyph(ctx: Ctx, x: number, y: number, dir: number, r: number, fill: string, lw = 3.4) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(DIR_ROT[dir]);
    ctx.beginPath();
    ctx.moveTo(-0.56 * r, -0.2 * r);
    ctx.lineTo(0.04 * r, -0.2 * r);
    ctx.lineTo(0.04 * r, -0.5 * r);
    ctx.lineTo(0.62 * r, 0);
    ctx.lineTo(0.04 * r, 0.5 * r);
    ctx.lineTo(0.04 * r, 0.2 * r);
    ctx.lineTo(-0.56 * r, 0.2 * r);
    ctx.closePath();
    ink(ctx, fill, lw);
    ctx.restore();
  }

  private drawArrows(ctx: Ctx) {
    // bốn ô chờ mờ quanh miệng vạc
    for (let d = 0; d < 4; d++) {
      const [x, y] = this.arrowPos(d);
      ctx.beginPath();
      ctx.arc(x, y, ARROW_R, 0, TAU);
      ctx.fillStyle = "rgba(40,24,46,0.28)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,246,224,0.3)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (const a of this.arrows) {
      const eta = a.at - this.stirT;
      if (eta > STIR_LEAD) continue;
      if (a.judge && a.jt > 0.32) continue;
      const [x, y] = this.arrowPos(a.dir);
      if (a.judge) {
        const u = a.jt / 0.32;
        ctx.globalAlpha = 1 - u;
        const r = ARROW_R * (1 + (a.judge === "miss" ? -0.2 : 0.5) * ease.outCubic(u));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ink(ctx, alpha(JUDGE_COLOR[a.judge], 0.5), 5);
        this.arrowGlyph(ctx, x, y, a.dir, r * 1.2, JUDGE_COLOR[a.judge]);
        ctx.globalAlpha = 1;
        continue;
      }
      const appear = clamp01((STIR_LEAD - eta) / 0.14);
      const k = clamp01(eta / STIR_LEAD);
      ctx.globalAlpha = appear;
      ctx.beginPath();
      ctx.arc(x, y, ARROW_R, 0, TAU);
      ink(ctx, "rgba(64,38,44,0.9)", 4.5, K.goldLight);
      this.arrowGlyph(ctx, x, y, a.dir, ARROW_R * 1.2 * (0.8 + 0.2 * appear), K.cream);
      // vòng nhịp: khít viền là lúc bấm
      ctx.beginPath();
      ctx.arc(x, y, ARROW_R + k * 60, 0, TAU);
      ctx.strokeStyle = eta < W_GREAT ? "#b6f0a0" : "#ffffff";
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawFly(ctx: Ctx, time: number) {
    const f = this.fly;
    if (!f || f.t >= 1) return;
    const u = ease.inQuad(clamp01(f.t));
    const x = lerp(f.x, CX, clamp01(f.t));
    const y = lerp(f.y, CY - 6, u) - Math.sin(clamp01(f.t) * Math.PI) * 70;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.t * 5);
    drawIngredient(ctx, f.mat, 0, 0, 1.5 * (1 - u * 0.35), time);
    ctx.restore();
  }

  /** Bình thuốc bật ra khỏi vạc với màu sản phẩm; hỏng mẻ thì chỉ có khói đen. */
  private drawProduct(ctx: Ctx, time: number) {
    const q = brewQuality(this.accuracy);
    if (q < 0) {
      for (let i = 0; i < 6; i++) {
        const u = (this.endT * 0.5 + i / 6) % 1;
        ctx.fillStyle = `rgba(38,32,46,${(1 - u) * 0.55})`;
        ellipsePath(ctx, CX + Math.sin(i * 2.1 + time) * (30 + u * 80), CY - 20 - u * 280, 34 + u * 60, 30 + u * 50);
        ctx.fill();
      }
      return;
    }
    const c = this.productColor();
    const up = ease.outBack(clamp01(this.endT / 0.45));
    const x = CX;
    const y = CY - 30 - up * 122 + Math.sin(time * 3) * 5;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y, 150, c, 0.55);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(time * 2.4) * 0.1);
    ctx.scale(up, up);
    roundRectPath(ctx, -13, -62, 26, 30, 6);
    ink(ctx, "rgba(226,242,252,0.75)", 4);
    roundRectPath(ctx, -17, -76, 34, 16, 6);
    ink(ctx, "#c9a06a", 4);
    ellipsePath(ctx, 0, 0, 44, 42);
    ink(ctx, "rgba(226,242,252,0.6)", 4.5);
    ctx.save();
    ellipsePath(ctx, 0, 0, 40, 38);
    ctx.clip();
    ctx.fillStyle = c;
    ctx.fillRect(-50, -10 + Math.sin(time * 4) * 2, 100, 60);
    ctx.fillStyle = lighten(c, 0.5);
    ctx.fillRect(-50, -10 + Math.sin(time * 4) * 2, 100, 5);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ellipsePath(ctx, -20, -16, 7, 14, 0.5);
    ctx.fill();
    if (this.experiment) label(ctx, "?", 0, 10, { size: 34, color: K.cream });
    ctx.restore();
    for (let i = 0; i < 4 + q * 2; i++) {
      const a = time * 1.6 + i * (TAU / (4 + q * 2));
      sparkle(ctx, x + Math.cos(a) * 82, y + Math.sin(a) * 66, 8 + Math.sin(time * 6 + i) * 4, i % 2 ? "#ffffff" : K.goldLight, a);
    }
  }

  private drawHud(ctx: Ctx, view: MiniView, time: number) {
    const stepNo = this.phase === "end" ? 7 : this.phase === "stir" ? 7 : this.step * 2 + (this.phase === "heat" ? 2 : 1);
    const name = this.phase === "drop" ? "Thả nguyên liệu" : this.phase === "heat" ? "Giữ lửa" : this.phase === "stir" ? "Khuấy" : "Hoàn tất";
    hudTop(ctx, view, time, { scoreLabel: "ĐỘ CHUẨN", score: this.accuracy, right: `Bước ${stepNo}/7`, rightSub: name });
    const T = Math.max(view.top, 0) + 14;
    if (this.phase === "stir" || (this.phase === "end" && this.arrows.length)) {
      // dãy mũi tên của pha khuấy
      const n = this.arrows.length;
      const w = n * 38 + 24;
      darkPanel(ctx, CX - w / 2, T, w, 62, 18);
      this.arrows.forEach((a, i) => {
        const x = CX - ((n - 1) * 38) / 2 + i * 38;
        const col = a.judge ? JUDGE_COLOR[a.judge] : i === this.cur ? K.cream : "#8a7078";
        this.arrowGlyph(ctx, x, T + 31, a.dir, i === this.cur ? 26 : 21, col, 2.4);
      });
    } else {
      // thứ tự thả của công thức
      const w = 396;
      darkPanel(ctx, CX - w / 2, T, w, 62, 18);
      label(ctx, this.experiment ? "THỬ NGHIỆM" : (this.recipe?.name ?? "").toUpperCase(), CX - w / 2 + 16, T + 14, { size: 11.5, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
      for (let i = 0; i < 3; i++) {
        const x = CX - 118 + i * 118;
        const doneI = i < this.dropVals.length;
        const now = i === this.step && this.phase === "drop";
        const bump = now ? 1 + 0.08 * Math.sin(time * 6) : 1;
        if (now) {
          ctx.beginPath();
          ctx.arc(x, T + 38, 21, 0, TAU);
          ctx.fillStyle = "rgba(255,229,138,0.28)";
          ctx.fill();
          ctx.strokeStyle = K.goldLight;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.globalAlpha = doneI ? 0.45 : 1;
        drawIngredient(ctx, this.ings[i], x, T + 38, 0.62 * bump, time);
        ctx.globalAlpha = 1;
        label(ctx, String(i + 1), x - 30, T + 38, { size: 15, color: now ? K.goldLight : "#d9c3b0", lw: 3 });
        if (doneI) label(ctx, "✓", x + 15, T + 46, { size: 20, color: K.good, lw: 3.4 });
        if (i < 2) label(ctx, "›", x + 59, T + 37, { size: 24, color: "#d9c3b0", lw: 0 });
      }
    }
    // gợi ý phím cho lần đầu của mỗi công đoạn
    const by = Math.min(view.bottom, STAGE_H) - 30;
    const showHint = (this.phase === "drop" && this.seen.drop === 1 && this.wait <= 0) || (this.phase === "heat" && this.seen.heat === 1) || (this.phase === "stir" && this.stirT < 6);
    if (showHint) {
      ctx.globalAlpha = this.phase === "stir" ? clamp01(6 - this.stirT) : 1;
      roundRectPath(ctx, CX - 330, by - 58, 660, 82, 20);
      ctx.fillStyle = "rgba(36,22,40,0.6)";
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (this.phase === "drop" && this.seen.drop === 1 && this.wait <= 0) {
      hints(ctx, CX, by, [["1 2 3", "Thả nguyên liệu kế tiếp"], ["Chuột", "Bấm vào đĩa"]]);
      label(ctx, "Thả đúng thứ tự công thức, đúng lúc bong bóng chuyển XANH", CX, by - 36, { size: 17, weight: 700, lw: 4 });
    } else if (this.phase === "heat" && this.seen.heat === 1) {
      hints(ctx, CX, by, [["Giữ Space", "Quạt lửa"], ["Thả Space", "Để nguội bớt"]]);
      label(ctx, "Giữ kim nhiệt nằm trong vạch sáng", CX, by - 36, { size: 17, weight: 700, lw: 4 });
    } else if (this.phase === "stir" && this.stirT < 6) {
      ctx.globalAlpha = clamp01((6 - this.stirT) / 1);
      hints(ctx, CX, by, DIR_KEY.map((k, i) => [k, ["Trái", "Lên", "Phải", "Xuống"][i]] as [string, string]));
      label(ctx, "Bấm đúng hướng khi vòng sáng khít viền mũi tên", CX, by - 36, { size: 17, weight: 700, lw: 4 });
      ctx.globalAlpha = 1;
    }
    if (this.phase === "end") {
      const q = brewQuality(this.accuracy);
      const text = q < 0 ? "HỎNG MẺ…" : q >= 2 ? "XUẤT SẮC!" : q === 1 ? "MẺ TỐT!" : "CƠ BẢN";
      banner(ctx, text, this.endT / END_DUR, { color: q < 0 ? K.miss : q >= 2 ? K.goldLight : K.cream, sub: `Độ chuẩn ${this.accuracy}`, y: 150 });
    }
  }
}

/* ------------------------- nguyên liệu vẽ đơn giản ------------------------- */

/** Vẽ một nguyên liệu quanh tâm (x, y) theo màu của nó: lá, giọt, tinh thể, vảy, thịt cá, vỏ cây hoặc cục quặng. */
function drawIngredient(ctx: Ctx, id: MatId, x: number, y: number, s: number, time: number) {
  const def = MAT_BY_ID[id];
  const c = def.color;
  const a = def.accent;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  switch (def.shape) {
    case "leaf": {
      for (const [rot, k] of [[-0.5, 1], [0.55, 0.85]] as const) {
        ctx.save();
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.quadraticCurveTo(-15 * k, 2, 0, -20 * k);
        ctx.quadraticCurveTo(15 * k, 2, 0, 16);
        ctx.closePath();
        ink(ctx, c, 2.6);
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.lineTo(0, -13 * k);
        ctx.strokeStyle = a;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "drop":
    case "jelly":
    case "flask": {
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.bezierCurveTo(5, -10, 16, -3, 16, 7);
      ctx.bezierCurveTo(16, 17, 8, 21, 0, 21);
      ctx.bezierCurveTo(-8, 21, -16, 17, -16, 7);
      ctx.bezierCurveTo(-16, -3, -5, -10, 0, -21);
      ctx.closePath();
      ink(ctx, c, 2.6);
      ctx.fillStyle = a;
      ellipsePath(ctx, -6, 4, 3.4, 6.5, 0.4);
      ctx.fill();
      if (def.shape === "jelly") {
        ctx.fillStyle = OUTLINE;
        ellipsePath(ctx, -4.5, 9, 1.7, 2.2);
        ctx.fill();
        ellipsePath(ctx, 5.5, 9, 1.7, 2.2);
        ctx.fill();
      }
      break;
    }
    case "crystal":
    case "diamond":
    case "gem":
    case "shield": {
      for (const [dx, h, w, rot] of [[-9, 15, 6.5, -0.35], [9, 17, 7, 0.3], [0, 23, 9, 0]] as const) {
        ctx.save();
        ctx.translate(dx, 12);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.moveTo(-w, 4);
        ctx.lineTo(-w, -h * 0.9);
        ctx.lineTo(0, -h * 1.45);
        ctx.lineTo(w, -h * 0.9);
        ctx.lineTo(w, 4);
        ctx.closePath();
        ink(ctx, c, 2.6);
        ctx.beginPath();
        ctx.moveTo(-w * 0.2, 2);
        ctx.lineTo(-w * 0.2, -h * 0.9);
        ctx.lineTo(0, -h * 1.3);
        ctx.lineTo(-w * 0.75, -h * 0.85);
        ctx.lineTo(-w * 0.75, 2);
        ctx.closePath();
        ctx.fillStyle = a;
        ctx.fill();
        ctx.restore();
      }
      sparkle(ctx, 11, -15, 3 + Math.sin(time * 5) * 1.4, "#ffffff", time);
      break;
    }
    case "scale": {
      for (const [dx, dy, r] of [[-9, 5, 11], [9, 5, 11], [0, -4, 13]] as const) {
        ctx.beginPath();
        ctx.moveTo(dx - r, dy - r * 0.5);
        ctx.quadraticCurveTo(dx - r, dy + r, dx, dy + r * 1.1);
        ctx.quadraticCurveTo(dx + r, dy + r, dx + r, dy - r * 0.5);
        ctx.quadraticCurveTo(dx, dy - r * 1.1, dx - r, dy - r * 0.5);
        ctx.closePath();
        ink(ctx, c, 2.6);
        ctx.beginPath();
        ctx.arc(dx, dy - r * 0.1, r * 0.55, Math.PI * 0.15, Math.PI * 0.85);
        ctx.strokeStyle = a;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      break;
    }
    case "meat": {
      ctx.beginPath();
      ctx.moveTo(15, -17);
      ctx.lineTo(24, -5);
      ctx.lineTo(12, -2);
      ctx.closePath();
      ink(ctx, darken(c, 0.15), 2.4);
      ellipsePath(ctx, -2, 2, 18, 13, -0.35);
      ink(ctx, c, 2.6);
      ctx.strokeStyle = a;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      for (const k of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(k - 5, 5 - k * 0.3);
        ctx.quadraticCurveTo(k - 1, 1 - k * 0.3, k + 2, -5 - k * 0.3);
        ctx.stroke();
      }
      break;
    }
    case "bark":
    case "log": {
      ctx.rotate(-0.25);
      roundRectPath(ctx, -19, -11, 38, 22, 8);
      ink(ctx, c, 2.6);
      ctx.strokeStyle = a;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      for (const yy of [-4, 2.5]) {
        ctx.beginPath();
        ctx.moveTo(-12, yy);
        ctx.quadraticCurveTo(0, yy - 3, 12, yy + 1);
        ctx.stroke();
      }
      ellipsePath(ctx, 15, 0, 4, 8);
      ink(ctx, a, 2);
      break;
    }
    case "pearl": {
      ellipsePath(ctx, 0, 0, 17, 17);
      ink(ctx, c, 2.6);
      ctx.fillStyle = a;
      ellipsePath(ctx, 4, 5, 10, 9);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ellipsePath(ctx, -6, -7, 4, 3, -0.6);
      ctx.fill();
      break;
    }
    default: {
      // cục quặng / đá
      ctx.beginPath();
      ctx.moveTo(-17, 8);
      ctx.lineTo(-13, -8);
      ctx.lineTo(-2, -17);
      ctx.lineTo(13, -11);
      ctx.lineTo(18, 5);
      ctx.lineTo(8, 16);
      ctx.lineTo(-9, 16);
      ctx.closePath();
      ink(ctx, c, 2.6);
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.moveTo(-9, -5);
      ctx.lineTo(-1, -12);
      ctx.lineTo(3, -3);
      ctx.lineTo(-5, 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(7, 3);
      ctx.lineTo(13, 4);
      ctx.lineTo(8, 11);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

export const create: MiniFactory = (env) => new AlchemyGame(env);
