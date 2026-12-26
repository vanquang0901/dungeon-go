/**
 * Luyện Kiếm (Group B): đấu tập 1-1 nhìn ngang với Hình Nhân Tập Luyện.
 *
 * Ba bài liên tiếp: (1) đỡ đòn chém, (2) lướt né đòn đâm, (3) đấu tập cho tới khi
 * hình nhân cạn thể lực. Mọi đòn của hình nhân đều có vệt báo trước chạy từ nó tới
 * người chơi: vệt chạm người = lúc trúng. Vệt đỏ cong = chém (đỡ được), vệt vàng
 * thẳng = đâm (phải lướt né). Đòn nhử khựng lại giữa chừng rồi mới ra đòn thật.
 *
 * Logic tách hẳn khỏi combat trong dungeon: không dùng World, chỉ là máy trạng thái.
 */

import { clamp, clamp01, damp, ease, lerp, TAU } from "../core/math";
import { type Appearance, drawChibi, type Outfit, type Vec3, type WeaponLook } from "../render/chibi";
import { poseFor } from "../render/chibiAnim";
import { alpha, type Ctx, drawGlow, ellipsePath, ink, mix, OUTLINE, roundRectPath, sparkle, starPath } from "../render/draw";
import {
  banner, comboMult, darkPanel, drawHero, hints, hudTop, K, keycap, label, meter, MiniFx, paintClouds, paintGround,
  paintHills, paintMotes, paintSky, paintSun, paintTreeline, paintTufts, paintVignette, pulse,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

/* --------------------------------- cấu hình -------------------------------- */

export const SWORD_DURATION = 80;
const GROUND = 572;
const HERO_X = 486;
const DUMMY_X = 812;
const HERO_SCALE = 2.5;
const HERO_ANGLE = 0.3;

const ATK_DUR = 0.3;
/** Thời điểm nhát chém chạm mục tiêu, tính từ lúc bấm. */
const ATK_HIT = 0.12;
const DASH_DUR = 0.42;
const DASH_CD = 0.45;
const GUARD_CD = 0.3;
const STUN = 1.2;
const STRIKE = 0.13;
const STAMINA = 100;
const HIT_DMG = 5;
const PARRY_DMG = 5;
/**
 * Đòn nhử: vệt báo chạy tới 66% rồi khựng, tụt lại và chạy tiếp. Mốc khựng luôn nằm
 * trước mấu vàng (cửa sổ hoàn hảo) nên ai canh mấu vàng mới bấm sẽ không bị lừa.
 */
const FAKE_AT = 0.66;
const FAKE_DUR = 0.14;
const FAKE_BACK = 0.3;

export const SWORD_PTS = { block: 40, perfect: 120, dodge: 60, hit: 10, lesson: [150, 150, 300], time: 8, heart: 100 };
/** Hệ số điểm theo độ khó: đòn nhanh và hiểm hơn thì mỗi pha xử lý đáng giá hơn. */
export const SWORD_TIER_MULT = [1, 1.2, 1.4];

type AtkKind = "slash" | "thrust";
type Phase = "intro" | "idle" | "attack" | "open" | "stun" | "down";
type Act = "atk" | "guard" | "dash";

interface Attack {
  id: number;
  kind: AtkKind;
  /** Thời gian lấy đà nếu không nhử. */
  wind: number;
  /** Số giây trễ thêm của đòn nhử (0 = đòn thật). */
  feint: number;
  t: number;
}

interface Cfg {
  wind: number;
  thrust: number;
  /** Hệ số lấy đà của các đòn nối tiếp trong chuỗi. */
  chain: number;
  gap: [number, number];
  /** Cửa sổ Đỡ Hoàn Hảo (giây trước lúc trúng). */
  perfect: number;
  /** Thời gian thế đỡ còn hiệu lực sau khi bấm. */
  guard: number;
  /** Thời gian bất tử của cú lướt. */
  iframe: number;
  /** Thời gian hình nhân sơ hở sau khi bị hoá giải. */
  open: number;
  feint: number;
  feintDelay: number;
}

/** Khó hơn bằng tốc độ, cửa sổ hẹp, chuỗi đòn và đòn nhử; máu / thể lực giữ nguyên. */
const TIERS: Cfg[] = [
  { wind: 0.9, thrust: 0.95, chain: 0.8, gap: [1.0, 1.35], perfect: 0.16, guard: 0.42, iframe: 0.34, open: 1.0, feint: 0, feintDelay: 0.4 },
  { wind: 0.72, thrust: 0.78, chain: 0.76, gap: [0.8, 1.1], perfect: 0.13, guard: 0.37, iframe: 0.3, open: 0.86, feint: 0.18, feintDelay: 0.38 },
  { wind: 0.58, thrust: 0.63, chain: 0.74, gap: [0.6, 0.9], perfect: 0.105, guard: 0.32, iframe: 0.27, open: 0.74, feint: 0.3, feintDelay: 0.34 },
];

/** Chuỗi đòn theo [bài][độ khó]: S = chém, T = đâm; số sau là trọng số. */
const PATTERNS: [string, number][][][] = [
  [[["S", 1]], [["S", 6], ["SS", 4]], [["S", 3], ["SS", 4], ["SSS", 3]]],
  [[["T", 1]], [["T", 5], ["TT", 3], ["ST", 2]], [["T", 3], ["TT", 3], ["ST", 2], ["TST", 2]]],
  [
    [["S", 5], ["T", 4]],
    [["S", 3], ["T", 2.5], ["SS", 2], ["ST", 2], ["TS", 1.5], ["SST", 1]],
    [["S", 1.5], ["T", 1.5], ["SS", 1.5], ["ST", 2], ["TS", 2], ["STS", 1.5], ["SST", 1.5], ["TTS", 1]],
  ],
];

const LESSONS = [
  { name: "Đỡ đòn", goal: "Đỡ thành công 5 đòn chém (vệt đỏ)", need: 5 },
  { name: "Né đòn đâm", goal: "Lướt né 5 đòn đâm (vệt vàng)", need: 5 },
  { name: "Đấu tập", goal: "Hoá giải đòn rồi phản công cho tới khi hình nhân cạn thể lực", need: STAMINA },
];

const NOTE_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/** Kiếm gỗ tập luyện cho người chưa có kiếm (hoặc đang cầm cung). */
const WOOD_SWORD: WeaponLook = { kind: "sword", tier: 0, blade: "#dba669", trim: "#a8703f", gem: "#a8703f" };

const RON_LOOK: Appearance = { gender: "male", skin: "#f3cfa8", hair: "#e6e6ee", eyes: "#4a5a7a" };
const RON_OUTFIT: Outfit = {
  armor: { kind: "robe", main: "#5b6f96", trim: "#e9dcc0", accent: "#f2c14e" },
  pants: { kind: "long", main: "#3f4a66", trim: "#2f3850" },
};

/* ------------------------------- tư thế hình nhân --------------------------- */

interface DPose {
  /** Ngả người: dương = chồm về phía người chơi. */
  lean: number;
  /** Trượt về phía người chơi (px). */
  dx: number;
  /** Góc bắp tay, cẳng tay, kiếm (0 = chĩa thẳng về người chơi, âm = hướng lên). */
  a1: number;
  a2: number;
  sw: number;
  /** Độ giơ nắp vung làm khiên 0..1. */
  shield: number;
  sq: number;
}

const P_IDLE: DPose = { lean: 0, dx: 0, a1: 0.95, a2: -0.55, sw: -1.2, shield: 0.35, sq: 1 };
const P_GUARD: DPose = { lean: -0.08, dx: -8, a1: 0.7, a2: -0.9, sw: -1.45, shield: 1, sq: 0.98 };
const P_SLASH_WIND: DPose = { lean: -0.2, dx: -14, a1: -2.15, a2: -2.5, sw: -2.45, shield: 0, sq: 1.04 };
const P_SLASH_HIT: DPose = { lean: 0.3, dx: 150, a1: 0.5, a2: 0.35, sw: 0.5, shield: 0, sq: 0.96 };
const P_THRUST_WIND: DPose = { lean: -0.26, dx: -46, a1: 2.5, a2: 0.1, sw: 0, shield: 0, sq: 1.05 };
const P_THRUST_HIT: DPose = { lean: 0.22, dx: 185, a1: 0.05, a2: 0, sw: 0, shield: 0, sq: 0.95 };
const P_OPEN: DPose = { lean: 0.34, dx: 60, a1: 1.15, a2: 0.95, sw: 0.85, shield: 0, sq: 0.97 };
const P_STUN: DPose = { lean: 0, dx: 0, a1: 1.5, a2: 1.75, sw: 1.95, shield: 0, sq: 1 };
const P_DOWN: DPose = { lean: -1.36, dx: -34, a1: -0.6, a2: -0.9, sw: -1.2, shield: 0, sq: 1 };

const POSE_KEYS: (keyof DPose)[] = ["lean", "dx", "a1", "a2", "sw", "shield", "sq"];

function mixPose(a: DPose, b: DPose, t: number): DPose {
  const out = { ...a };
  for (const k of POSE_KEYS) out[k] = lerp(a[k], b[k], t);
  return out;
}

const totalOf = (a: Attack) => a.wind + a.feint;

/** Tiến độ 0..1 của vệt báo trước tại thời điểm `t` của đòn: 1 = trúng. */
function teleAt(a: Attack, t: number) {
  if (a.feint <= 0) return clamp01(t / a.wind);
  const fakeAt = a.wind * FAKE_AT;
  if (t < fakeAt) return t / a.wind;
  const back = fakeAt + FAKE_DUR;
  if (t < back) return lerp(FAKE_AT, FAKE_BACK, (t - fakeAt) / FAKE_DUR);
  return lerp(FAKE_BACK, 1, clamp01((t - back) / (totalOf(a) - back)));
}

/* ----------------------------------- trò ----------------------------------- */

export class SwordGame implements MiniGame {
  done = false;
  score = 0;
  hearts = 3;
  combo = 0;
  bestCombo = 0;
  hits = 0;
  blocks = 0;
  perfects = 0;
  dodges = 0;
  hurts = 0;
  /** Bài đang học 0..2. */
  lesson = 0;
  progress = 0;
  lessonsDone = 0;
  stamina = STAMINA;
  /** Thời gian đã đấu (không tính màn giới thiệu bài). */
  t = 0;
  phase: Phase = "intro";
  result: "win" | "dead" | "time" | null = null;
  readonly cfg: Cfg;
  /** Hệ số điểm của độ khó đang chơi. */
  readonly k: number;

  private dT = 0;
  private dDur = 1.5;
  private seq: Attack[] = [];
  private seqI = 0;
  private atkId = 0;
  private goalMet = false;
  private lastKind: AtkKind = "slash";

  // người chơi
  private atkT = -1;
  private atkN = 0;
  private guardT = 0;
  private guardAge = 0;
  private guardCd = 0;
  private dashT = -1;
  private dashCd = 0;
  /** Vừa né trúng một đòn: được ra đòn kế tiếp ngay, không phải chờ hết cú lướt. */
  private dashFree = false;
  private hOff = 0;
  private stagger = 0;
  private invuln = 0;
  private kb = 0;
  private buf: Act | null = null;
  private bufT = 0;

  // diễn hoạt
  private dp: DPose = { ...P_IDLE };
  private dHit = 0;
  private dGuard = 0;
  private stopT = 0;
  private slowT = 0;
  private endT = 0;
  private endAge = 0;
  private cheerT = 0;
  private bannerT = 9;
  private bannerDur = 1.5;
  private bannerText = "";
  private bannerSub = "";
  private bannerColor: string = K.goldLight;
  private fx = new MiniFx();
  private heroEnv: Pick<MiniEnv, "look" | "outfit">;
  private slashPath: number[] = [];
  private thrustPath: number[] = [];

  constructor(private env: MiniEnv) {
    const tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[tier];
    this.k = SWORD_TIER_MULT[tier];
    const own = env.outfit.weapon ?? null;
    // cung không chém / đỡ được: mượn kiếm gỗ của võ đường
    const outfit: Outfit = own && own.kind !== "bow" ? env.outfit : { ...env.outfit, weapon: WOOD_SWORD };
    this.heroEnv = { look: env.look, outfit };
    // đường đi của vệt báo trước: chém = cung từ trên cao bổ xuống, đâm = đường thẳng ngang ngực
    const ax = DUMMY_X - 44;
    const ay = GROUND - 304;
    const cx = HERO_X + 196;
    const cy = GROUND - 392;
    const bx = HERO_X + 34;
    const by = GROUND - 116;
    for (let i = 0; i <= 28; i++) {
      const u = i / 28;
      const v = 1 - u;
      this.slashPath.push(v * v * ax + 2 * v * u * cx + u * u * bx, v * v * ay + 2 * v * u * cy + u * u * by);
      this.thrustPath.push(lerp(DUMMY_X - 96, HERO_X + 6, u), GROUND - 118);
    }
    this.showLesson();
  }

  get timeLeft() {
    return Math.max(0, SWORD_DURATION - this.t);
  }

  get mult() {
    return comboMult(this.combo);
  }

  /** Cộng điểm đã nhân hệ số độ khó; trả về số điểm thực cộng. */
  private gain(base: number) {
    const pts = Math.round(base * this.k);
    this.score += pts;
    return pts;
  }

  /** Hình nhân đang sơ hở hoặc choáng: chém lúc này mới trúng. */
  get canHit() {
    return this.phase === "open" || this.phase === "stun";
  }

  /**
   * Đòn đang tới, đúng những gì người chơi nhìn thấy: loại đòn, đã lấy đà bao lâu,
   * mốc trúng nếu không nhử (`wind`) và mốc trúng thật (`total`).
   */
  incoming(): { id: number; kind: AtkKind; age: number; wind: number; total: number; feint: boolean } | null {
    if (this.phase !== "attack") return null;
    const a = this.seq[this.seqI];
    return { id: a.id, kind: a.kind, age: a.t, wind: a.wind, total: totalOf(a), feint: a.feint > 0 };
  }

  /* --------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.bannerT += dt;
    if (this.done) return;
    if (inp.downP || inp.pressed.includes("KeyJ")) this.queue("atk");
    if (inp.rightP || inp.pressed.includes("KeyK")) this.queue("guard");
    if (inp.actionP) this.queue("dash");
    // hit-stop khi Đỡ Hoàn Hảo: đứng hình một nhịp rồi trôi chậm lại
    if (this.stopT > 0) {
      this.stopT -= dt;
      return;
    }
    let d = dt;
    if (this.slowT > 0) {
      this.slowT -= dt;
      d = dt * 0.4;
    }
    if (this.endT > 0) {
      this.endT -= dt;
      this.endAge += dt;
      this.stagger = Math.max(0, this.stagger - dt);
      this.kb = Math.max(0, this.kb - dt * 5);
      this.dHit = Math.max(0, this.dHit - dt * 6);
      this.stepPose(d);
      if (this.endT <= 0) this.done = true;
      return;
    }
    this.stepHero(d);
    this.stepDummy(d);
    this.stepPose(d);
    if (this.phase !== "intro" && this.endT <= 0) {
      this.t += d;
      if (this.t >= SWORD_DURATION) this.finish("time");
    }
  }

  private queue(a: Act) {
    this.buf = a;
    this.bufT = 0.16;
  }

  private stepHero(d: number) {
    this.guardCd = Math.max(0, this.guardCd - d);
    this.dashCd = Math.max(0, this.dashCd - d);
    this.invuln = Math.max(0, this.invuln - d);
    this.stagger = Math.max(0, this.stagger - d);
    this.kb = Math.max(0, this.kb - d * 5);
    this.cheerT = Math.max(0, this.cheerT - d);
    if (this.atkT >= 0) {
      const before = this.atkT;
      this.atkT += d;
      if (before < ATK_HIT && this.atkT >= ATK_HIT) this.landHit();
      if (this.atkT >= ATK_DUR) this.atkT = -1;
    }
    if (this.guardT > 0) {
      this.guardT -= d;
      this.guardAge += d;
      if (this.guardT <= 0) {
        // đỡ hụt: hạ kiếm, phải chờ một nhịp mới đỡ lại được
        this.guardT = 0;
        this.guardCd = GUARD_CD;
      }
    }
    if (this.dashT >= 0) {
      this.dashT += d;
      if (this.dashT >= DASH_DUR) {
        this.dashT = -1;
        this.dashCd = this.dashFree ? 0 : DASH_CD;
        this.dashFree = false;
      }
    }
    if (this.buf) {
      this.bufT -= d;
      if (this.tryAct(this.buf) || this.bufT <= 0) this.buf = null;
    }
  }

  private tryAct(a: Act) {
    if (this.stagger > 0 || this.phase === "down") return false;
    // đang lướt thì chưa làm gì khác được, trừ khi cú lướt vừa né trúng một đòn
    if (this.dashT >= 0 && !this.dashFree) return false;
    // đã vung kiếm thì phải vung cho tới lúc chạm
    if (this.atkT >= 0 && this.atkT < ATK_HIT) return false;
    const hx = HERO_X + this.hOff;
    if (a === "atk") {
      if (this.atkT >= 0) return false;
      this.guardT = 0;
      this.dashT = -1;
      this.dashFree = false;
      this.atkT = 0;
      this.atkN += 1;
      this.env.sfx(this.atkN % 3 === 0 ? "swingHeavy" : "swing", 0.6);
      return true;
    }
    if (a === "guard") {
      if (this.guardT > 0 || this.guardCd > 0) return false;
      this.atkT = -1;
      this.dashT = -1;
      this.dashFree = false;
      this.guardT = this.cfg.guard;
      this.guardAge = 0;
      this.env.sfx("shield", 0.35);
      return true;
    }
    if (this.dashCd > 0 && !this.dashFree) return false;
    this.atkT = -1;
    this.guardT = 0;
    this.dashT = 0;
    this.dashFree = false;
    this.env.sfx("dash", 0.7);
    this.fx.burst(hx, GROUND - 6, { n: 8, kind: "smoke", color: "#e8d2a4", speed: 170, angle: 0, spread: 1.2, gravity: -60, r: 10, life: 0.5 });
    return true;
  }

  /** Nhát chém của người chơi chạm tới hình nhân. */
  private landHit() {
    const x = DUMMY_X - this.dp.dx - 46;
    const y = GROUND - 112;
    if (this.canHit) {
      this.combo += 1;
      this.hits += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const pts = this.gain(SWORD_PTS.hit * this.mult);
      this.dHit = 1;
      const heavy = this.atkN % 3 === 0;
      this.env.sfx(heavy ? "hitHeavy" : "hit", 0.75);
      this.env.note(NOTE_SCALE[Math.min(NOTE_SCALE.length - 1, Math.floor(this.combo / 2))] - 5, 0.12, 0.1);
      this.fx.text(x + 10, y - 86, `+${pts}`, this.mult >= 3 ? K.goldLight : K.cream, 24 + Math.min(10, this.mult * 2));
      this.fx.burst(x, y, { n: heavy ? 12 : 8, kind: "chip", color: ["#f2d267", "#e6c88e", "#fff3b0"], speed: 330, angle: -0.5, spread: 2.2, gravity: 800, r: 6 });
      this.fx.ring(x, y, "#ffffff", 12, heavy ? 84 : 60, 0.22, 5);
      this.fx.shake(heavy ? 6 : 3, 0.12);
      if (this.combo % 5 === 0 && this.combo <= 20) {
        this.fx.text(x, y - 150, `CHUỖI x${this.mult}!`, K.goldLight, 30, 1);
        this.fx.ring(x, y - 30, K.goldLight, 20, 130, 0.45, 5);
      }
      if (this.lesson === 2) {
        this.stamina = Math.max(0, this.stamina - HIT_DMG);
        if (this.stamina <= 0) this.finish("win");
      }
      return;
    }
    if (this.phase === "attack") {
      // chém bừa lúc nó đang ra đòn: bị phản
      if (this.invuln > 0) return;
      this.dp = { ...(this.seq[this.seqI].kind === "slash" ? P_SLASH_HIT : P_THRUST_HIT) };
      this.env.sfx("clink", 0.7);
      this.hurt("BỊ PHẢN!");
      return;
    }
    if (this.phase === "idle") {
      // nó đang thủ thế: nắp vung chặn lại, không mất gì nhưng cũng không được gì
      this.dGuard = 0.34;
      this.kb = 0.6;
      this.env.sfx("clink", 0.7);
      this.fx.text(x, y - 96, "BỊ CHẶN", "#d8d2c8", 22, 0.7);
      this.fx.burst(x + 14, y - 6, { n: 6, kind: "spark", color: ["#ffffff", "#d8e2f0"], speed: 220, gravity: 300, r: 6 });
    }
  }

  private stepDummy(d: number) {
    this.dT += d;
    this.dHit = Math.max(0, this.dHit - d * 6);
    this.dGuard = Math.max(0, this.dGuard - d);
    switch (this.phase) {
      case "intro":
        if (this.dT >= this.dDur) this.toIdle(0.55);
        break;
      case "idle":
        if (this.dT >= this.dDur) this.startSequence();
        break;
      case "attack": {
        const a = this.seq[this.seqI];
        const before = a.t;
        a.t += d;
        const tot = totalOf(a);
        const fakeAt = a.wind * FAKE_AT;
        if (a.feint > 0 && before < fakeAt && a.t >= fakeAt) {
          this.env.sfx("whoosh", 0.5);
          this.fx.text(DUMMY_X - 30, GROUND - 268, "?!", "#ffd9a0", 30, 0.6);
        }
        if (before < tot - STRIKE && a.t >= tot - STRIKE) this.env.sfx(a.kind === "slash" ? "swingHeavy" : "whoosh", 0.7);
        if (a.t >= tot) this.impact(a);
        break;
      }
      case "open":
      case "stun":
        if (this.dT >= this.dDur) {
          if (this.goalMet) this.nextLesson();
          else this.toIdle();
        }
        break;
      default:
        break;
    }
  }

  private toIdle(gap?: number) {
    this.phase = "idle";
    this.dT = 0;
    this.dDur = gap ?? this.env.rng.range(this.cfg.gap[0], this.cfg.gap[1]);
  }

  private toOpen(k = 1) {
    this.phase = "open";
    this.dT = 0;
    this.dDur = this.cfg.open * k;
    this.fx.text(DUMMY_X - 70, GROUND - 262, "SƠ HỞ!", K.good, 26, 0.9);
  }

  private startSequence() {
    const rng = this.env.rng;
    const tier = clamp(Math.round(this.env.tier), 0, 2);
    const pat = rng.weighted(PATTERNS[this.lesson][tier], (p) => p[1])[0];
    this.seq = [];
    let prevFeint = false;
    for (let i = 0; i < pat.length; i++) {
      const kind: AtkKind = pat[i] === "S" ? "slash" : "thrust";
      const base = (kind === "slash" ? this.cfg.wind : this.cfg.thrust) * (i > 0 ? this.cfg.chain : 1);
      const feint: boolean = !prevFeint && this.cfg.feint > 0 && rng.chance(this.cfg.feint);
      prevFeint = feint;
      this.seq.push({ id: ++this.atkId, kind, wind: base * rng.range(0.94, 1.06), feint: feint ? this.cfg.feintDelay : 0, t: 0 });
    }
    this.beginAttack(0);
  }

  private beginAttack(i: number) {
    this.seqI = i;
    this.phase = "attack";
    this.dT = 0;
    const a = this.seq[i];
    this.lastKind = a.kind;
    this.env.sfx("telegraph", a.kind === "slash" ? 0.55 : 0.7);
  }

  /** Vệt báo trước chạm người chơi: xét đỡ / né / trúng. */
  private impact(a: Attack) {
    this.dp = { ...(a.kind === "slash" ? P_SLASH_HIT : P_THRUST_HIT) };
    const dashing = this.dashT >= 0 && this.dashT <= this.cfg.iframe;
    if (this.invuln > 0) {
      this.after(false);
      return;
    }
    if (a.kind === "slash") {
      if (this.guardT > 0) this.blocked(this.guardAge <= this.cfg.perfect);
      else if (dashing) {
        // lướt khỏi đòn chém: an toàn nhưng không tạo được sơ hở
        this.fx.text(HERO_X - 60, GROUND - 236, "Tránh được", "#d8d2c8", 20, 0.7);
        this.after(false);
      } else this.hurt("TRÚNG ĐÒN!");
      return;
    }
    if (dashing) this.dodged();
    else this.hurt(this.guardT > 0 ? "KHÔNG ĐỠ ĐƯỢC!" : "TRÚNG ĐÒN!");
  }

  private blocked(perfect: boolean) {
    const x = HERO_X + 74;
    const y = GROUND - 132;
    this.blocks += 1;
    this.guardT = 0;
    this.guardCd = 0;
    if (this.lesson === 0) this.addProgress();
    if (perfect) {
      this.perfects += 1;
      const pp = this.gain(SWORD_PTS.perfect);
      this.stopT = 0.08;
      this.slowT = 0.22;
      this.cheerT = 1.3;
      this.env.sfx("block", 0.9);
      this.env.sfx("crit", 0.7);
      this.env.note(7, 0.2, 0.12);
      this.env.note(14, 0.3, 0.1);
      this.fx.text(x - 20, y - 120, "ĐỠ HOÀN HẢO!", K.goldLight, 40, 1.1);
      this.fx.text(x + 110, y - 60, `+${pp}`, K.goldLight, 26);
      this.fx.burst(x, y, { n: 26, kind: "spark", color: [K.goldLight, "#ffffff", "#ffb347"], speed: 520, gravity: 260, r: 11, life: 0.7 });
      this.fx.ring(x, y, K.goldLight, 16, 150, 0.4, 8);
      this.fx.ring(x, y, "#ffffff", 8, 90, 0.26, 5);
      this.fx.flash("#fff6d0", 0.32);
      this.fx.shake(9, 0.22);
      this.phase = "stun";
      this.dT = 0;
      this.dDur = STUN;
      this.fx.text(DUMMY_X - 20, GROUND - 270, "CHOÁNG!", "#ffd9a0", 26, 1);
      if (this.lesson === 2) {
        this.stamina = Math.max(0, this.stamina - PARRY_DMG);
        if (this.stamina <= 0) this.finish("win");
      }
      return;
    }
    const bp = this.gain(SWORD_PTS.block);
    this.kb = 1;
    this.env.sfx("block", 0.8);
    this.fx.text(x - 30, y - 110, "ĐỠ!", K.great, 30, 0.8);
    this.fx.text(x + 70, y - 60, `+${bp}`, K.cream, 22);
    this.fx.burst(x, y, { n: 10, kind: "spark", color: ["#ffffff", K.great], speed: 300, gravity: 300, r: 7 });
    this.fx.shake(4, 0.12);
    this.after(true);
  }

  private dodged() {
    this.dodges += 1;
    this.dashFree = true;
    this.dashCd = 0;
    const got = this.gain(SWORD_PTS.dodge);
    if (this.lesson === 1) this.addProgress();
    this.env.sfx("whoosh", 0.6);
    this.env.note(4, 0.14, 0.09);
    const x = HERO_X + this.hOff;
    this.fx.text(x, GROUND - 240, "NÉ ĐẸP!", K.good, 32, 0.9);
    this.fx.text(x + 86, GROUND - 196, `+${got}`, K.cream, 22);
    this.fx.burst(HERO_X + 30, GROUND - 118, { n: 10, kind: "spark", color: ["#fff3b0", "#ffffff"], speed: 320, angle: Math.PI, spread: 0.9, gravity: 100, r: 7 });
    this.after(true, 1.25);
  }

  private addProgress() {
    this.progress += 1;
    if (this.progress >= LESSONS[this.lesson].need) this.goalMet = true;
  }

  /** Sau một đòn đã được xử lý: nối đòn tiếp theo, hoặc hình nhân sơ hở, hoặc lùi về thủ. */
  private after(answered: boolean, openK = 1) {
    const next = this.seqI + 1;
    if (next < this.seq.length && !this.goalMet) this.beginAttack(next);
    else if (answered) this.toOpen(openK);
    else this.toIdle();
  }

  private hurt(msg: string) {
    this.hearts -= 1;
    this.hurts += 1;
    this.combo = 0;
    this.atkT = -1;
    this.guardT = 0;
    this.dashT = -1;
    this.dashFree = false;
    this.buf = null;
    this.stagger = 0.4;
    this.invuln = 1.1;
    this.env.sfx("hurt", 0.9);
    this.fx.text(HERO_X, GROUND - 244, msg, K.red, 30, 1);
    this.fx.burst(HERO_X + 20, GROUND - 120, { n: 12, kind: "star", color: ["#ff6b6b", "#ffd9a0"], speed: 320, gravity: 500, r: 8 });
    this.fx.flash("#ff5a5a", 0.26);
    this.fx.shake(13, 0.32);
    if (this.hearts <= 0) this.finish("dead");
    else this.toIdle(1.0);
  }

  private showLesson() {
    const L = LESSONS[this.lesson];
    this.bannerT = 0;
    this.bannerDur = 1.7;
    this.bannerText = `BÀI ${this.lesson + 1}: ${L.name.toUpperCase()}`;
    this.bannerSub = L.goal;
    this.bannerColor = K.goldLight;
  }

  private nextLesson() {
    const bonus = this.gain(SWORD_PTS.lesson[this.lesson]);
    this.lessonsDone += 1;
    this.cheerT = 1.4;
    this.env.sfx("waveClear", 0.7);
    this.fx.text(STAGE_W / 2, 380, `HOÀN THÀNH BÀI ${this.lesson + 1}  +${bonus}`, K.good, 34, 1.5);
    this.fx.burst(STAGE_W / 2, 400, { n: 18, kind: "star", color: [K.goldLight, "#ffffff", K.good], speed: 380, gravity: 300, r: 9, life: 1 });
    // nghỉ giữa hai bài: hồi một tim
    if (this.hearts < 3) {
      this.hearts += 1;
      this.env.sfx("heal", 0.6);
      this.fx.text(HERO_X, GROUND - 250, "+1 tim", "#ff8fa0", 26, 1.2);
    }
    this.lesson += 1;
    this.progress = 0;
    this.goalMet = false;
    this.phase = "intro";
    this.dT = 0;
    this.dDur = 1.6;
    this.showLesson();
  }

  private finish(kind: "win" | "dead" | "time") {
    if (this.endT > 0 || this.done) return;
    this.result = kind;
    this.atkT = -1;
    this.guardT = 0;
    this.dashT = -1;
    this.buf = null;
    this.endAge = 0;
    this.bannerT = 0;
    this.bannerDur = 2.2;
    if (kind === "win") {
      this.gain(SWORD_PTS.lesson[2]);
      const timeBonus = this.gain(this.timeLeft * SWORD_PTS.time);
      const heartBonus = this.gain(this.hearts * SWORD_PTS.heart);
      this.lessonsDone = 3;
      this.phase = "down";
      this.endT = 2.2;
      this.bannerText = "XUẤT SẮC!";
      this.bannerSub = `Thưởng thời gian +${timeBonus} · Tim còn lại +${heartBonus}`;
      this.bannerColor = K.goldLight;
      this.env.sfx("fanfare", 0.8);
      this.fx.flash("#fff3b0", 0.4);
      this.fx.shake(10, 0.4);
      this.fx.burst(DUMMY_X, GROUND - 120, { n: 30, kind: "chip", color: ["#f2d267", "#e6c88e"], speed: 460, gravity: 700, r: 8, life: 1 });
      this.fx.burst(STAGE_W / 2, 300, { n: 26, kind: "star", color: [K.goldLight, "#ffffff", "#ff8a7a"], speed: 460, gravity: 320, r: 10, life: 1.2 });
    } else if (kind === "dead") {
      this.phase = "idle";
      this.endT = 1.7;
      this.bannerText = "HẾT TIM!";
      this.bannerSub = "Đọc vệt báo trước: đỏ thì đỡ, vàng thì lướt";
      this.bannerColor = K.red;
      this.env.sfx("fail", 0.8);
    } else {
      this.phase = "idle";
      this.endT = 1.5;
      this.bannerText = "HẾT GIỜ!";
      this.bannerSub = "";
      this.bannerColor = K.cream;
      this.env.sfx("waveClear", 0.7);
    }
  }

  outcome(): MiniOutcome {
    return {
      score: Math.round(this.score),
      success: this.result === "win",
      stats: [
        { label: "Bài hoàn thành", value: `${this.lessonsDone}/3` },
        { label: "Đỡ Hoàn Hảo", value: String(this.perfects) },
        { label: "Đỡ thường · Né", value: `${this.blocks - this.perfects} · ${this.dodges}` },
        { label: "Chuỗi chém dài nhất", value: String(this.bestCombo) },
        { label: "Tim còn lại", value: `${Math.max(0, this.hearts)}/3` },
      ],
      events: [{ type: "parry", n: this.perfects }],
    };
  }

  /* ------------------------------ tư thế hình nhân ------------------------- */

  private dummyTarget(): DPose {
    switch (this.phase) {
      case "attack": {
        const a = this.seq[this.seqI];
        const W = a.kind === "slash" ? P_SLASH_WIND : P_THRUST_WIND;
        const H = a.kind === "slash" ? P_SLASH_HIT : P_THRUST_HIT;
        const rem = totalOf(a) - a.t;
        if (rem <= STRIKE) return mixPose(W, H, ease.outCubic(clamp01(1 - rem / STRIKE)));
        let p = mixPose(P_IDLE, W, ease.outCubic(clamp01(a.t / (a.wind * 0.42))));
        if (a.feint > 0) {
          // giả vờ vung một nửa rồi rụt lại
          const u = (a.t - a.wind * FAKE_AT) / (FAKE_DUR + 0.1);
          if (u > 0 && u < 1) p = mixPose(p, H, ease.arc(u) * 0.38);
        }
        return p;
      }
      case "open":
        return P_OPEN;
      case "stun": {
        const p = { ...P_STUN };
        p.lean = Math.sin(this.dT * 10) * 0.17 * (1 - 0.5 * clamp01(this.dT / this.dDur));
        return p;
      }
      case "down":
        return P_DOWN;
      default:
        return this.dGuard > 0 ? P_GUARD : P_IDLE;
    }
  }

  private stepPose(d: number) {
    const tgt = this.dummyTarget();
    const lam = this.phase === "down" ? 7 : this.phase === "attack" ? 34 : 16;
    for (const k of POSE_KEYS) this.dp[k] = damp(this.dp[k], tgt[k], lam, d);
    this.hOff = damp(this.hOff, this.heroOffset(), 34, d);
  }

  private heroOffset() {
    let off = -26 * this.kb;
    if (this.atkT >= 0) off += ease.arc(clamp01(this.atkT / ATK_DUR)) * 150;
    if (this.dashT >= 0) {
      const u = this.dashT / DASH_DUR;
      off -= (u < 0.5 ? ease.outCubic(u / 0.5) : 1 - ease.inOutQuad((u - 0.5) / 0.5)) * 190;
    }
    if (this.stagger > 0) off -= ease.outCubic(1 - this.stagger / 0.4) * 34 * (this.stagger / 0.4 + 0.3);
    return off;
  }

  /* ---------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);
    this.drawRon(ctx, time);

    const a = this.phase === "attack" ? this.seq[this.seqI] : null;
    this.drawDummy(ctx, time);
    this.drawPlayer(ctx, time);
    if (a) this.drawTelegraph(ctx, a, time);
    this.drawPrompts(ctx, a, time);

    fx.draw(ctx);
    ctx.restore();

    hudTop(ctx, view, time, {
      score: this.score, timeLeft: this.timeLeft, timeTotal: SWORD_DURATION, combo: this.combo, mult: this.mult,
      hearts: Math.max(0, this.hearts), heartsMax: 3,
    });
    this.drawObjective(ctx, view);
    if (this.t < 7 && !this.result) {
      ctx.globalAlpha = clamp01((7 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 30, [["J / Chuột trái", "Chém"], ["K / Chuột phải", "Đỡ"], ["Space", "Lướt né"]]);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / this.bannerDur, {
      y: this.result ? STAGE_H * 0.4 : 222, size: this.result ? 76 : 50, color: this.bannerColor, sub: this.bannerSub || undefined,
    });
    paintVignette(ctx, view, 0.26);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    paintSky(ctx, view, [[0, "#86cdf2"], [0.6, "#cfeede"], [1, "#fff0c2"]], view.top, 360);
    paintSun(ctx, 1010, 100, 42);
    paintClouds(ctx, view, time, { y: 90, n: 5, speed: 7, alpha: 0.9, band: 80 });
    paintHills(ctx, view, { baseY: 300, amp: 44, color: "#a7d9a6", seed: 2, wave: 340 });
    paintTreeline(ctx, view, { baseY: 336, color: "#6dbb7c", light: "#8ed494", seed: 7, size: 70, pines: 0.4 });
    // tường võ đường + mái ngói chạy hết bề ngang
    const wl = view.left - 10;
    const ww = view.right - view.left + 20;
    ctx.fillStyle = "#f6e7c8";
    ctx.fillRect(wl, 332, ww, 112);
    ctx.fillStyle = "rgba(190,150,96,0.2)";
    ctx.fillRect(wl, 412, ww, 32);
    const x0 = Math.floor(view.left / 170) * 170;
    for (let x = x0; x <= view.right + 20; x += 170) {
      roundRectPath(ctx, x - 9, 328, 18, 118, 4);
      ink(ctx, "#a8703f", 3);
    }
    ctx.beginPath();
    ctx.rect(wl, 300, ww, 36);
    ink(ctx, "#c75f55", 3.4);
    ctx.fillStyle = "#e58274";
    ctx.fillRect(wl, 303, ww, 9);
    ctx.strokeStyle = alpha(OUTLINE, 0.3);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = Math.floor(view.left / 34) * 34; x <= view.right + 34; x += 34) {
      ctx.moveTo(x, 314);
      ctx.lineTo(x, 334);
    }
    ctx.stroke();
    // sân đất nện + vòng đấu
    paintGround(ctx, view, 444, "#ecd6a2", "#d2aa72", "#c79a62");
    ellipsePath(ctx, STAGE_W / 2 + 8, GROUND + 6, 486, 106);
    ctx.fillStyle = "#f6e6bc";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 7;
    ctx.stroke();
    ellipsePath(ctx, STAGE_W / 2 + 8, GROUND + 6, 472, 97);
    ctx.strokeStyle = alpha(OUTLINE, 0.22);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(150,104,62,0.12)";
    for (let i = 0; i < 18; i++) {
      ellipsePath(ctx, 230 + ((i * 211) % 840), GROUND - 60 + ((i * 97) % 150), 10 + (i % 3) * 4, 4);
      ctx.fill();
    }
    paintTufts(ctx, view, { y0: 448, y1: 470, n: 28, seed: 3 });
    paintTufts(ctx, view, { y0: 676, y1: Math.max(view.bottom, STAGE_H), n: 26, seed: 8 });
    this.drawFlag(ctx, 92, 456, "#ff8a7a", time);
    this.drawFlag(ctx, 1196, 456, "#62a8e8", time + 1.3);
    this.drawRack(ctx, 300, 486);
    this.drawStrawPost(ctx, 1046, 492, 1, 2);
    this.drawStrawPost(ctx, 1126, 508, 0.86, 5);
    paintMotes(ctx, view, time, 12, "#fff8d8", 5);
  }

  /** Cờ đuôi nheo dựng dọc sân tập. */
  private drawFlag(ctx: Ctx, x: number, y: number, color: string, time: number) {
    roundRectPath(ctx, x - 5, y - 214, 10, 218, 4);
    ink(ctx, "#b98352", 3);
    ctx.beginPath();
    ctx.moveTo(x + 5, y - 206);
    for (let i = 0; i <= 6; i++) ctx.lineTo(x + 58 + Math.sin(time * 3 + i * 0.9) * 6 * (0.3 + i / 6), y - 206 + i * 18);
    ctx.lineTo(x + 5, y - 98);
    ctx.closePath();
    ink(ctx, color, 3.2);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ellipsePath(ctx, x + 30, y - 154, 13, 13);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + 24, y - 148);
    ctx.lineTo(x + 36, y - 160);
    ctx.stroke();
    ellipsePath(ctx, x, y - 216, 8, 8);
    ink(ctx, K.gold, 2.6);
  }

  /** Giá để kiếm gỗ. */
  private drawRack(ctx: Ctx, x: number, y: number) {
    ctx.fillStyle = "rgba(40,24,46,0.18)";
    ellipsePath(ctx, x, y + 2, 84, 10);
    ctx.fill();
    for (const s of [-1, 1]) {
      roundRectPath(ctx, x + s * 66 - 6, y - 96, 12, 98, 4);
      ink(ctx, "#a8703f", 3);
    }
    for (const yy of [y - 84, y - 30]) {
      roundRectPath(ctx, x - 74, yy, 148, 10, 5);
      ink(ctx, "#c99a62", 3);
    }
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(x - 44 + i * 30, y - 8);
      ctx.rotate(-Math.PI / 2 + (i - 1.5) * 0.07);
      roundRectPath(ctx, 0, -3, 22, 6, 3);
      ink(ctx, "#7a4a34", 2);
      roundRectPath(ctx, 20, -7, 5, 14, 2);
      ink(ctx, "#c98a4a", 2);
      ctx.beginPath();
      ctx.moveTo(25, -4);
      ctx.lineTo(96, -3);
      ctx.lineTo(104, 0);
      ctx.lineTo(96, 3);
      ctx.lineTo(25, 4);
      ctx.closePath();
      ink(ctx, "#e2b07a", 2);
      ctx.restore();
    }
  }

  /** Cột rơm tập chém. */
  private drawStrawPost(ctx: Ctx, x: number, y: number, s: number, seed: number) {
    ctx.fillStyle = "rgba(40,24,46,0.18)";
    ellipsePath(ctx, x, y + 2, 34 * s, 8 * s);
    ctx.fill();
    roundRectPath(ctx, x - 8 * s, y - 40 * s, 16 * s, 42 * s, 4);
    ink(ctx, "#a8703f", 3);
    roundRectPath(ctx, x - 26 * s, y - 150 * s, 52 * s, 116 * s, 18 * s);
    ink(ctx, "#f2d267", 3.2);
    ctx.strokeStyle = alpha("#b98a2a", 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const px = x - 18 * s + i * 7.4 * s;
      ctx.moveTo(px, y - 142 * s + ((i + seed) % 3) * 6);
      ctx.lineTo(px + 2, y - 44 * s - ((i + seed) % 2) * 8);
    }
    ctx.stroke();
    for (const yy of [-126, -92, -58]) {
      roundRectPath(ctx, x - 28 * s, y + yy * s, 56 * s, 8 * s, 4);
      ink(ctx, "#9a6a48", 2.2);
    }
    ctx.strokeStyle = "#e0b93a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo(x + i * 7 * s, y - 148 * s);
      ctx.lineTo(x + i * 12 * s, y - 168 * s);
    }
    ctx.stroke();
  }

  /** Thầy Ron đứng xem bên giá kiếm, gật gù khi đỡ đẹp. */
  private drawRon(ctx: Ctx, time: number) {
    const anim = this.result === "win" ? "victory" : this.cheerT > 0 ? "emote" : "idle";
    drawChibi(ctx, {
      x: 176, y: 510, scale: 1.7, angle: 0.75, pose: poseFor(anim, 0, time, null, false), look: RON_LOOK, outfit: RON_OUTFIT, time,
    });
    label(ctx, "Thầy Ron", 176, 528, { size: 13, color: "#fff6e0", lw: 3 });
  }

  private drawPlayer(ctx: Ctx, time: number) {
    const x = HERO_X + this.hOff;
    const y = GROUND;
    const blink = this.invuln > 0 && this.stagger <= 0 && Math.sin(time * 40) > 0 ? 0.55 : 1;
    const flash = this.stagger > 0 ? this.stagger / 0.4 : 0;
    const base = { scale: HERO_SCALE, angle: HERO_ANGLE, time, weapon: true, flash, alpha: blink };
    if (this.result === "win") {
      drawHero(ctx, this.heroEnv, x, y, { ...base, anim: "victory" });
      return;
    }
    if (this.result === "dead") {
      drawHero(ctx, this.heroEnv, x, y, { ...base, anim: "death", u: clamp01(this.endAge / 0.8), alpha: 1 });
      return;
    }
    if (this.stagger > 0) {
      drawHero(ctx, this.heroEnv, x, y, { ...base, anim: "hit", u: 1 - this.stagger / 0.4 });
      return;
    }
    if (this.dashT >= 0) {
      // bóng mờ kéo theo cú lướt
      const u = this.dashT / DASH_DUR;
      for (let i = 2; i >= 1; i--) {
        drawHero(ctx, this.heroEnv, x + i * 34 * (u < 0.5 ? 1 : -0.6), y, { ...base, anim: "dash", u, alpha: 0.2 / i, shadow: false });
      }
      drawHero(ctx, this.heroEnv, x, y, { ...base, anim: "dash", u });
      return;
    }
    if (this.atkT >= 0) {
      const u = clamp01(this.atkT / ATK_DUR);
      const kind = this.atkN % 3;
      drawHero(ctx, this.heroEnv, x, y, { ...base, anim: kind === 1 ? "slash1" : kind === 2 ? "slash2" : "thrust", u });
      this.drawSlashFx(ctx, x, kind, u);
      return;
    }
    if (this.guardT > 0) {
      this.drawGuard(ctx, x, y, time);
      return;
    }
    drawHero(ctx, this.heroEnv, x, y, { ...base, anim: "idle" });
  }

  /** Thế đỡ: kiếm dựng chéo trước mặt. Không có sẵn trong bộ animation nên tự chỉnh pose. */
  private drawGuard(ctx: Ctx, x: number, y: number, time: number) {
    const outfit = this.heroEnv.outfit;
    const w = outfit.weapon ? outfit.weapon.kind : null;
    const pose = poseFor("idle", 0, time, w, !!outfit.offhand);
    const k = ease.outCubic(clamp01(this.guardAge / 0.07));
    const hand: Vec3 = [lerp(pose.handR[0], 7, k), lerp(pose.handR[1], 12, k), lerp(pose.handR[2], 35, k)];
    pose.handR = hand;
    const n = Math.hypot(-0.1, 0.42, 0.9);
    pose.weaponDir = [-0.1 / n, 0.42 / n, 0.9 / n];
    if (w === "greatsword") pose.handL = [2, 10, 32];
    pose.lean = -1.5 * k;
    pose.footR = [4, 0];
    pose.footL = [-5, 0];
    pose.squashY = 1 - 0.03 * k;
    pose.face = "focus";
    drawChibi(ctx, { x, y, scale: HERO_SCALE, angle: HERO_ANGLE, pose, look: this.heroEnv.look, outfit, time });
    // vòng cung chắn đòn: vàng trong cửa sổ hoàn hảo, xanh nhạt khi đã đỡ sớm
    const hot = this.guardAge <= this.cfg.perfect;
    const fade = clamp01(this.guardT / 0.12);
    ctx.save();
    ctx.globalAlpha = (hot ? 0.9 : 0.5) * fade;
    ctx.lineCap = "round";
    ctx.strokeStyle = hot ? K.goldLight : K.great;
    ctx.lineWidth = hot ? 9 : 6;
    ctx.beginPath();
    ctx.arc(x + 14, y - 118, 78 + (hot ? 6 * k : 0), -1.05, 0.95);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x + 14, y - 118, 78 + (hot ? 6 * k : 0), -0.8, 0.7);
    ctx.stroke();
    ctx.restore();
  }

  /** Vệt kiếm của người chơi. */
  private drawSlashFx(ctx: Ctx, x: number, kind: number, u: number) {
    const v = clamp01((u - 0.18) / 0.6);
    if (v <= 0 || v >= 1) return;
    ctx.save();
    ctx.globalAlpha = 1 - v;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#ffffff";
    const cx = x + 56;
    const cy = GROUND - 112;
    if (kind === 0) {
      ctx.lineWidth = 12 * (1 - v) + 3;
      ctx.beginPath();
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx + 60 + 130 * ease.outCubic(v), cy - 4);
      ctx.stroke();
    } else {
      const a0 = kind === 1 ? -1.3 : 1.2;
      const a1 = kind === 1 ? 1.2 : -1.3;
      ctx.lineWidth = 16 * (1 - v) + 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 104, a0, lerp(a0, a1, ease.outCubic(Math.min(1, v + 0.35))), kind !== 1);
      ctx.stroke();
      ctx.strokeStyle = alpha("#bfe9ff", 0.8);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 118, a0, lerp(a0, a1, ease.outCubic(Math.min(1, v + 0.2))), kind !== 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private strokePath(ctx: Ctx, pts: number[], u0: number, u1: number, color: string, lw: number) {
    const n = pts.length / 2 - 1;
    const i0 = clamp01(u0) * n;
    const i1 = clamp01(u1) * n;
    if (i1 <= i0) return;
    const at = (f: number): [number, number] => {
      const i = Math.min(n - 1, Math.floor(f));
      const k = f - i;
      return [lerp(pts[i * 2], pts[i * 2 + 2], k), lerp(pts[i * 2 + 1], pts[i * 2 + 3], k)];
    };
    ctx.beginPath();
    const s = at(i0);
    ctx.moveTo(s[0], s[1]);
    for (let i = Math.floor(i0) + 1; i < i1; i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
    const e = at(i1);
    ctx.lineTo(e[0], e[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    return e;
  }

  /** Vệt báo trước: nền mờ là đường đi, phần sáng là tiến độ, mấu vàng cuối đường là cửa sổ hoàn hảo. */
  private drawTelegraph(ctx: Ctx, a: Attack, time: number) {
    const slash = a.kind === "slash";
    const col = slash ? "#ff5a5a" : "#ffd34d";
    const pts = slash ? this.slashPath : this.thrustPath;
    const p = teleAt(a, a.t);
    const tot = totalOf(a);
    ctx.save();
    this.strokePath(ctx, pts, 0, 1, alpha(col, 0.2), slash ? 30 : 26);
    if (slash) this.strokePath(ctx, pts, teleAt(a, tot - this.cfg.perfect), 1, alpha("#fff3b0", 0.55 + 0.2 * Math.sin(time * 16)), 30);
    else this.strokePath(ctx, pts, teleAt(a, tot - this.cfg.iframe), 1, alpha("#ffffff", 0.4 + 0.15 * Math.sin(time * 16)), 26);
    const head = this.strokePath(ctx, pts, 0, p, col, slash ? 15 : 13);
    this.strokePath(ctx, pts, 0, p, "rgba(255,255,255,0.85)", 4);
    if (head) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, head[0], head[1], 46, col, 0.9);
      ctx.globalCompositeOperation = "source-over";
      sparkle(ctx, head[0], head[1], 16 + 4 * Math.sin(time * 30), "#ffffff", time * 6);
    }
    if (!slash) {
      // mũi tên chỉ hướng đâm
      ctx.strokeStyle = alpha("#fff3b0", 0.8);
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const x = lerp(DUMMY_X - 130, HERO_X + 50, (i + ((time * 2.4) % 1)) / 4);
        ctx.beginPath();
        ctx.moveTo(x + 12, GROUND - 130);
        ctx.lineTo(x, GROUND - 118);
        ctx.lineTo(x + 12, GROUND - 106);
        ctx.stroke();
      }
    }
    ctx.restore();
    // dấu cảnh báo trên đầu hình nhân
    const bx = DUMMY_X - this.dp.dx + 4;
    const by = GROUND - 286 - Math.abs(Math.sin(time * 14)) * 5;
    ellipsePath(ctx, bx, by, 22, 22);
    ink(ctx, col, 3.4);
    label(ctx, slash ? "!" : "!!", bx, by + 1, { size: 26, color: "#ffffff", lw: 5 });
  }

  /** Nhắc phím trên đầu người chơi (hai bài đầu, và bài 3 ở độ khó Dễ) + vòng ngắm khi hình nhân sơ hở. */
  private drawPrompts(ctx: Ctx, a: Attack | null, time: number) {
    if (this.result) return;
    const teach = this.lesson < 2 || this.env.tier <= 0;
    if (a && teach) {
      const hx = HERO_X + this.hOff;
      const y = GROUND - 250 - pulse(time, 10, 0, 5);
      const key = a.kind === "slash" ? "K" : "Space";
      const w = a.kind === "slash" ? 34 : 78;
      keycap(ctx, hx - w / 2, y, key, 34);
      label(ctx, a.kind === "slash" ? "ĐỠ" : "LƯỚT", hx, y - 34, { size: 18, color: a.kind === "slash" ? "#ffb0a8" : K.goldLight });
    }
    if (this.canHit) {
      const x = DUMMY_X - this.dp.dx - 12;
      const y = GROUND - 108;
      const r = 30 + pulse(time, 12, 0, 8);
      ctx.strokeStyle = alpha(K.good, 0.9);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
      const left = clamp01(1 - this.dT / this.dDur);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * left);
      ctx.stroke();
      if (teach) {
        keycap(ctx, x - 17, GROUND - 322, "J", 34);
        label(ctx, "CHÉM!", x, GROUND - 356, { size: 18, color: K.good });
      }
    }
  }

  private drawObjective(ctx: Ctx, view: MiniView) {
    const L = LESSONS[Math.min(2, this.lesson)];
    const cx = STAGE_W / 2;
    const y = Math.max(view.top, 0) + 84;
    darkPanel(ctx, cx - 240, y, 480, 46, 16);
    label(ctx, `BÀI ${Math.min(3, this.lesson + 1)}/3`, cx - 222, y + 24, { size: 17, align: "left", color: K.goldLight });
    label(ctx, L.name, cx - 132, y + 24, { size: 18, align: "left" });
    if (this.lesson < 2) {
      for (let i = 0; i < L.need; i++) {
        ellipsePath(ctx, cx + 222 - (L.need - 1 - i) * 30, y + 23, 10, 10);
        ink(ctx, i < this.progress ? (this.lesson === 0 ? "#ff8a7a" : K.goldLight) : "#5a3a40", 2.6);
      }
    } else {
      label(ctx, "Thể lực", cx + 4, y + 24, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
      meter(ctx, cx + 62, y + 15, 160, 16, this.stamina / STAMINA, { color: this.stamina < 35 ? K.red : "#ffb347" });
    }
  }

  /** Hình nhân rơm đế lật đật, đầu bao bố buộc khăn đỏ, một tay kiếm gỗ một tay nắp vung. */
  private drawDummy(ctx: Ctx, time: number) {
    const p = this.dp;
    const fl = this.dHit;
    const C = (hex: string) => (fl > 0.02 ? mix(hex, "#ffffff", Math.min(0.75, fl * 0.75)) : hex);
    const idle = this.phase === "idle" || this.phase === "intro";
    const x = DUMMY_X - p.dx;
    const y = GROUND;
    const face: "normal" | "angry" | "dizzy" | "tired" | "happy" =
      this.phase === "stun" || this.phase === "down" ? "dizzy" : this.phase === "attack" ? "angry" : this.phase === "open" ? "tired"
        : this.result === "dead" || this.result === "time" ? "happy" : "normal";

    ctx.fillStyle = "rgba(40,24,46,0.24)";
    ellipsePath(ctx, x, y + 4, 62, 14);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    // lật đật: cả người đung đưa quanh tâm đế
    const lean = p.lean - fl * 0.1 + (idle ? Math.sin(time * 2.4) * 0.035 : 0);
    ctx.translate(0, -24);
    ctx.rotate(lean);
    ctx.translate(0, 24);
    const sq = p.sq - fl * 0.07;
    ctx.scale(2 - sq, sq);

    // đế gỗ tròn
    ctx.beginPath();
    ctx.moveTo(-46, -22);
    ctx.quadraticCurveTo(-50, 8, 0, 8);
    ctx.quadraticCurveTo(50, 8, 46, -22);
    ctx.closePath();
    ink(ctx, C("#b98352"), 3.4);
    ellipsePath(ctx, 0, -22, 46, 11);
    ink(ctx, C("#dcae76"), 3);
    roundRectPath(ctx, -9, -66, 18, 48, 5);
    ink(ctx, C("#a8703f"), 3);

    const arm = (sx: number, sy: number, ex: number, ey: number, w: number, col: string) => {
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = w + 5;
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.stroke();
    };

    // tay sau cầm nắp vung
    const lidX = lerp(-20, 40, p.shield);
    const lidY = lerp(-82, -116, p.shield);
    const lid = () => {
      arm(-10, -126, lidX, lidY, 8, C("#c99a62"));
      ellipsePath(ctx, lidX + 4, lidY, 12 + 12 * p.shield, 25);
      ink(ctx, C("#c98a4a"), 3);
      ellipsePath(ctx, lidX + 4, lidY, 6 + 6 * p.shield, 15);
      ink(ctx, C("#e2b07a"), 2);
      ellipsePath(ctx, lidX + 4, lidY, 4, 4);
      ink(ctx, C("#8a5a3c"), 2);
    };
    if (p.shield <= 0.6) lid();

    // thân bao bố nhồi rơm
    ctx.strokeStyle = C("#e0b93a");
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      ctx.moveTo(i * 9, -58);
      ctx.lineTo(i * 12, -44 - (i % 2 ? 4 : 0));
      ctx.moveTo(i * 6, -146);
      ctx.lineTo(i * 9, -160);
    }
    ctx.stroke();
    roundRectPath(ctx, -40, -150, 80, 96, 32);
    ink(ctx, C("#e6c88e"), 3.4);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = alpha("#b98a52", 0.32);
    ellipsePath(ctx, -8, -54, 62, 20);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.24)";
    ellipsePath(ctx, 14, -134, 20, 9, 0.3);
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, -41, -80, 82, 9, 4);
    ink(ctx, C("#9a6a48"), 2.4);
    // miếng vá + đường khâu
    roundRectPath(ctx, -30, -116, 17, 15, 3);
    ink(ctx, C("#c9a57a"), 2);
    ctx.strokeStyle = C("#8a5a3c");
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(-18, -70 + i * 4 - 2);
      ctx.lineTo(-12, -70 + i * 4 + 1);
    }
    ctx.stroke();
    // bia tập trên ngực
    ellipsePath(ctx, 14, -106, 15, 15);
    ink(ctx, C("#fff6e0"), 2.4);
    ellipsePath(ctx, 14, -106, 9.5, 9.5);
    ctx.fillStyle = C("#ff6b6b");
    ctx.fill();
    ellipsePath(ctx, 14, -106, 4, 4);
    ctx.fillStyle = C("#fff6e0");
    ctx.fill();

    // đầu: bao bố buộc hai tai
    const hy = -182;
    for (const s of [-1, 1]) {
      ellipsePath(ctx, 2 + s * 22, hy - 26, 9, 14, s * 0.55);
      ink(ctx, C("#e6c88e"), 3);
    }
    ellipsePath(ctx, 2, hy, 33, 30);
    ink(ctx, C("#f0d8a4"), 3.4);
    // khăn đỏ + hai dải bay ra sau
    const fw = Math.sin(time * 5) * 5;
    for (const dy of [0, 9]) {
      ctx.beginPath();
      ctx.moveTo(-28, hy - 14);
      ctx.quadraticCurveTo(-48, hy - 20 + dy + fw, -66, hy - 6 + dy * 2 - fw);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = C("#e85d5d");
      ctx.lineWidth = 5.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(2, hy, 33, 30, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 13;
    ctx.lineCap = "butt";
    ctx.stroke();
    ctx.strokeStyle = C("#e85d5d");
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.lineCap = "round";
    // mặt
    const ex = [5, 23];
    const ey = hy + 2;
    ctx.strokeStyle = OUTLINE;
    ctx.fillStyle = OUTLINE;
    ctx.lineWidth = 2.8;
    if (face === "dizzy") {
      for (const e of ex) {
        ctx.beginPath();
        ctx.moveTo(e - 4.5, ey - 4.5);
        ctx.lineTo(e + 4.5, ey + 4.5);
        ctx.moveTo(e + 4.5, ey - 4.5);
        ctx.lineTo(e - 4.5, ey + 4.5);
        ctx.stroke();
      }
    } else if (face === "tired") {
      for (const [e, s] of [[ex[0], 1], [ex[1], -1]] as const) {
        ctx.beginPath();
        ctx.moveTo(e - 4 * s, ey - 4);
        ctx.lineTo(e + 3 * s, ey);
        ctx.lineTo(e - 4 * s, ey + 4);
        ctx.stroke();
      }
    } else if (face === "happy") {
      for (const e of ex) {
        ctx.beginPath();
        ctx.arc(e, ey + 2, 5, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else {
      for (const e of ex) {
        ellipsePath(ctx, e, ey, 4.4, 5.2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ellipsePath(ctx, e + 1.4, ey - 1.8, 1.5, 1.5);
        ctx.fill();
        ctx.fillStyle = OUTLINE;
      }
      if (face === "angry") {
        ctx.beginPath();
        ctx.moveTo(ex[0] - 7, ey - 12);
        ctx.lineTo(ex[0] + 5, ey - 7);
        ctx.moveTo(ex[1] + 7, ey - 12);
        ctx.lineTo(ex[1] - 5, ey - 7);
        ctx.stroke();
      }
    }
    // miệng khâu chỉ
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    if (face === "angry") {
      ctx.moveTo(7, ey + 15);
      ctx.lineTo(11, ey + 12);
      ctx.lineTo(15, ey + 15);
      ctx.lineTo(19, ey + 12);
      ctx.lineTo(23, ey + 15);
    } else if (face === "dizzy" || face === "tired") {
      ctx.ellipse(14, ey + 14, 4, 5, 0, 0, TAU);
    } else {
      ctx.arc(14, ey + 9, 7, Math.PI * 0.15, Math.PI * 0.85);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(255,120,140,0.4)";
    ellipsePath(ctx, 30, ey + 9, 5.5, 3.4);
    ctx.fill();
    ellipsePath(ctx, -3, ey + 9, 4, 3.2);
    ctx.fill();
    // chỏm rơm
    ctx.strokeStyle = C("#e0b93a");
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo(2 + i * 4, hy - 30);
      ctx.lineTo(2 + i * 9 + Math.sin(time * 3 + i) * 2, hy - 46 - (i % 2 ? 0 : 5));
    }
    ctx.stroke();
    if (face === "tired") {
      ctx.fillStyle = "#9fe8ff";
      ctx.beginPath();
      ctx.ellipse(40, hy - 6 + ((time * 40) % 16), 3.6, 6, 0, 0, TAU);
      ctx.fill();
    }

    if (p.shield > 0.6) lid();

    // tay kiếm: hai khúc gỗ có khớp
    const sx = 16;
    const sy = -128;
    const elx = sx + Math.cos(p.a1) * 30;
    const ely = sy + Math.sin(p.a1) * 30;
    const hx = elx + Math.cos(p.a2) * 28;
    const hyy = ely + Math.sin(p.a2) * 28;
    ctx.save();
    ctx.translate(hx, hyy);
    ctx.rotate(p.sw);
    roundRectPath(ctx, -13, -3.4, 24, 6.8, 3);
    ink(ctx, C("#7a4a34"), 2.2);
    roundRectPath(ctx, 9, -9, 6, 18, 2.5);
    ink(ctx, C("#c98a4a"), 2.2);
    ctx.beginPath();
    ctx.moveTo(15, -4.6);
    ctx.lineTo(94, -3.4);
    ctx.quadraticCurveTo(104, 0, 94, 3.4);
    ctx.lineTo(15, 4.6);
    ctx.closePath();
    ink(ctx, C("#e2b07a"), 2.6);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(20, -2.6, 68, 1.8);
    ctx.restore();
    arm(sx, sy, elx, ely, 9, C("#c99a62"));
    arm(elx, ely, hx, hyy, 8, C("#d9ad72"));
    for (const [jx, jy] of [[sx, sy], [elx, ely]]) {
      ellipsePath(ctx, jx, jy, 5.6, 5.6);
      ink(ctx, C("#b98352"), 2.2);
    }
    ellipsePath(ctx, hx, hyy, 7.5, 7.5);
    ink(ctx, C("#f0d8a4"), 2.6);

    // sao quay khi choáng
    if (this.phase === "stun" || this.phase === "down") {
      for (let i = 0; i < 3; i++) {
        const an = time * 5 + (i * TAU) / 3;
        starPath(ctx, 2 + Math.cos(an) * 32, hy - 52 + Math.sin(an) * 8, 9, 4, 5, an);
        ink(ctx, K.goldLight, 2);
      }
    }
    ctx.restore();
  }
}

export const create: MiniFactory = (env) => new SwordGame(env);
