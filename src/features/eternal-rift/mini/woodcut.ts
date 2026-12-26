/**
 * Đốn Gỗ Rừng Sồi (Group A): đứng bên trái hoặc phải một cây đang đứng và chặt
 * theo vòng nhịp co lại ở gốc cây. Cành, quả rơi từ tán xuống một bên (luôn báo
 * trước): phải đổi bên để né mà vẫn giữ nhịp.
 *
 * Mỗi nhịp chỉ chặt được một nhát: đúng lúc vòng chạm viền = Hoàn Hảo (1.5 khía),
 * lệch ít = Tốt (1), lệch nhiều = lệch nhịp (0.5, điểm thấp, không tăng chuỗi).
 * Thể lực cạn dần, mỗi nhát hồi một ít. Hết giờ (75 giây), hết thể lực hoặc hết
 * tim là kết thúc. Chuỗi 30 nhát chuẩn gọi ra cây cổ thụ; 10 nhát Hoàn Hảo liên
 * tiếp cho Vỏ Cây Phép; hoa linh cho Tinh Chất nếu nhát cuối là Hoàn Hảo.
 */

import { clamp, clamp01, damp, ease, lerp, TAU } from "../core/math";
import { MAT_BY_ID, type MatBag, type MatId } from "../meta/materials";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, darkPanel, drawHero, hash, hints, hudTop, type Judge, judgePop, K, keycap, label, meter, MiniFx, paintGround,
  paintHills, paintMotes, paintRays, paintSky, paintSun, paintTreeline, paintTufts, paintVignette, pulse, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

export type TreeKind = "oak" | "birch" | "pine" | "ancient";
type Side = -1 | 1;

interface TreeDef {
  name: string;
  /** Số khía cần chặt (cây thường cộng thêm 0–1 ngẫu nhiên). */
  hp: number;
  wood: number;
  bonus: number;
  trunk: string;
  cut: string;
  leaf: string;
  w: number;
  /** Tỉ lệ tán lá. */
  s: number;
}

const TREES: Record<TreeKind, TreeDef> = {
  oak: { name: "Sồi", hp: 11, wood: 2, bonus: 40, trunk: "#9a6a48", cut: "#f2cf9a", leaf: "#6fbe5a", w: 80, s: 1 },
  birch: { name: "Bạch dương", hp: 8, wood: 1, bonus: 25, trunk: "#efe6d6", cut: "#fff3d6", leaf: "#a9d96c", w: 58, s: 0.84 },
  pine: { name: "Thông", hp: 9, wood: 1, bonus: 30, trunk: "#8a5a40", cut: "#eec890", leaf: "#3f9a6a", w: 64, s: 0.92 },
  ancient: { name: "Cổ thụ", hp: 14, wood: 2, bonus: 250, trunk: "#7a5a8a", cut: "#e2c8ff", leaf: "#a884e0", w: 126, s: 1.22 },
};

interface Tree {
  kind: TreeKind;
  hp: number;
  max: number;
  cutL: number;
  cutR: number;
  flower: boolean;
  seed: number;
}

export interface Hazard {
  side: Side;
  /** Giây còn lại tới lúc rơi trúng chỗ đứng. */
  t: number;
  warn: number;
  /** Giây đã trôi từ lúc bắt đầu báo trước. */
  age: number;
  kind: "branch" | "acorn" | "cone";
  /** Lúc báo trước người chơi đang đứng đúng bên này. */
  threat: boolean;
  landed: boolean;
  hit: boolean;
  after: number;
  leafT: number;
}

interface Flyer {
  mat: MatId;
  sx: number;
  sy: number;
  t: number;
  dur: number;
}

/**
 * Theo độ khó: chu kỳ nhịp đầu→cuối (giây), cửa sổ Hoàn Hảo / Tốt (± giây), thời gian báo trước,
 * khoảng cách giữa hai lần rơi, tốc độ cạn thể lực đầu→cuối, tỉ lệ có hoa linh thứ nhất / thứ hai,
 * tỉ lệ rơi nối hai bên, hệ số điểm.
 */
const TIERS = [
  { beat: [0.86, 0.64], perf: 0.055, good: 0.14, warn: 1.1, gap: [3.4, 4.8], drain: [6.5, 10], flower: [0.25, 0], combo: 0, score: 1 },
  { beat: [0.76, 0.54], perf: 0.045, good: 0.12, warn: 0.9, gap: [2.7, 3.9], drain: [7.2, 11], flower: [0.5, 0.2], combo: 0.15, score: 1.25 },
  { beat: [0.66, 0.45], perf: 0.036, good: 0.1, warn: 0.7, gap: [2.1, 3.1], drain: [8, 12.5], flower: [0.75, 0.4], combo: 0.35, score: 1.5 },
];

export const DURATION = 75;
/** Trần cứng mỗi lượt. */
export const WOOD_CAPS: Record<string, number> = { wood: 60, ancient_wood: 4, magic_bark: 4, nature_essence: 2, herb: 5 };
const LOOT_ORDER: MatId[] = ["wood", "herb", "magic_bark", "ancient_wood", "nature_essence"];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const ANCIENT_EVERY = 30;
const FALL_DUR = 0.62;
const HAZ_FALL = 0.24;
const GRACE = 5;
/** Nới nền ra ngoài khung nhìn để lúc rung màn hình không hở mép. */
const SHAKE_PAD = 32;
const padView = (v: MiniView, p: number): MiniView => ({ ...v, left: v.left - p, top: v.top - p, right: v.right + p, bottom: v.bottom + p });

const GROUND_Y = 592;
const TREE_X = 640;
const SIDE_DX = 140;
const HERO_Y = 614;
const NOTCH_Y = 532;
const TRUNK_H = 330;
const RIM_R = 50;
const RING_R = 156;
const PILE_X = 176;
const PILE_Y = 690;

export class WoodcutGame implements MiniGame {
  done = false;
  score = 0;
  t = 0;
  hearts = 3;
  stamina = 100;
  chain = 0;
  bestChain = 0;
  perfChain = 0;
  bestPerfChain = 0;
  chops = 0;
  perfects = 0;
  weaks = 0;
  trees = 0;
  ancients = 0;
  crits = 0;
  dodges = 0;
  hitsTaken = 0;
  loot: MatBag = {};
  phase: "chop" | "fall" | "end" = "chop";
  side: Side = -1;
  /** Giây tới nhịp kế tiếp, giây từ nhịp vừa qua, chu kỳ nhịp hiện tại. */
  beatT: number;
  sinceBeat = 99;
  period: number;
  hazards: Hazard[] = [];
  tree: Tree;
  /** Giây còn lại của đợt vết khía phát sáng (Thu Hoạch Chí Mạng). */
  glowT = 0;
  reason = "";
  private beatIndex = 0;
  private usedBeat = 0;
  private fallen: Tree | null = null;
  private fallT = 0;
  private fallDir: Side = 1;
  private treeIndex = 0;
  private flowerAt: number[] = [];
  private ancientQueued = false;
  private ancientSpawned = 0;
  private glowCd: number;
  private hazCd: number;
  private pending: { side: Side; delay: number } | null = null;
  private hurtT = 0;
  private endT = 0;
  private fx = new MiniFx();
  private swing = new Swing(0.24);
  private heroX = TREE_X - SIDE_DX;
  private kick = 0;
  private noticeT = 9;
  private rimFlash = 0;
  private bannerT = 9;
  private bannerText = "";
  private bannerColor: string = K.goldLight;
  private flyers: Flyer[] = [];
  private rowBump: Partial<Record<MatId, number>> = {};
  private pileBump = 0;
  private cfg: (typeof TIERS)[number];
  private tier: number;

  constructor(private env: MiniEnv) {
    this.tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[this.tier];
    const rng = env.rng;
    if (rng.chance(this.cfg.flower[0])) this.flowerAt.push(rng.int(2, 6));
    if (rng.chance(this.cfg.flower[1])) this.flowerAt.push(rng.int(8, 13));
    this.period = this.cfg.beat[0];
    this.beatT = this.period * 1.25;
    this.glowCd = rng.range(8, 12);
    this.hazCd = rng.range(3.6, 4.8);
    this.tree = this.makeTree();
  }

  /* -------------------------------- logic -------------------------------- */

  get timeLeft() {
    return Math.max(0, DURATION - this.t);
  }

  get mult() {
    return 1 + Math.min(this.chain, 40) * 0.04;
  }

  /** Nhịp sắp tới còn chặt được không (mỗi nhịp một nhát). */
  get beatFree() {
    return this.phase === "chop" && this.usedBeat !== this.beatIndex + 1;
  }

  /** Số thứ tự của nhịp sắp tới (bot kiểm thử dùng để lên kế hoạch mỗi nhịp một lần). */
  get nextBeat() {
    return this.beatIndex + 1;
  }

  get ended() {
    return this.phase === "end";
  }


  private makeTree(): Tree {
    const rng = this.env.rng;
    const idx = this.treeIndex++;
    const r = rng.next();
    let kind: TreeKind = r < 0.4 ? "oak" : r < 0.7 ? "birch" : "pine";
    if (this.ancientQueued && this.ancientSpawned < WOOD_CAPS.ancient_wood) {
      kind = "ancient";
      this.ancientQueued = false;
      this.ancientSpawned += 1;
    }
    const hp = TREES[kind].hp + (kind === "ancient" ? 0 : rng.int(0, 1));
    return { kind, hp, max: hp, cutL: 0, cutR: 0, flower: this.flowerAt.includes(idx), seed: 1 + Math.floor(rng.next() * 900) };
  }

  update(dt: number, inp: MiniInput) {
    const fx = this.fx;
    fx.update(dt);
    this.swing.update(dt);
    this.bannerT += dt;
    this.noticeT += dt;
    this.kick = Math.max(0, this.kick - dt * 6);
    this.rimFlash = Math.max(0, this.rimFlash - dt * 5);
    this.pileBump = Math.max(0, this.pileBump - dt * 4);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.heroX = damp(this.heroX, TREE_X + this.side * SIDE_DX, 30, dt);
    for (const k of LOOT_ORDER) if (this.rowBump[k]) this.rowBump[k] = Math.max(0, (this.rowBump[k] ?? 0) - dt * 4);
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      if (f.t >= f.dur) {
        this.flyers.splice(i, 1);
        this.rowBump[f.mat] = 1;
        this.pileBump = 1;
        this.env.sfx("pickup", 0.3);
      }
    }
    // cành đã rơi xuống đất: nằm lại một lúc rồi tan
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      if (!hz.landed) continue;
      hz.after += dt;
      if (hz.after > 0.6) this.hazards.splice(i, 1);
    }
    if (this.done) return;
    if (this.phase === "end") {
      this.endT -= dt;
      if (this.endT <= 0) this.done = true;
      return;
    }

    this.t += dt;
    const u = clamp01(this.t / DURATION);
    this.period = lerp(this.cfg.beat[0], this.cfg.beat[1], u);

    // input: chấm theo vòng nhịp người chơi vừa nhìn thấy, rồi mới cho đồng hồ nhịp chạy
    let want = 0;
    if (inp.leftP) want = -1;
    if (inp.rightKeyP) want = want === -1 ? -this.side : 1;
    if (want !== 0) this.press(want as Side);

    this.sinceBeat += dt;
    this.beatT -= dt;
    if (this.beatT <= 0) {
      this.beatIndex += 1;
      this.sinceBeat = -this.beatT;
      this.beatT += this.period;
      this.rimFlash = 1;
      if (this.phase === "chop") this.env.note(this.beatIndex % 4 === 0 ? -5 : -12, 0.05, 0.035);
    }

    if (this.phase === "fall") {
      this.fallT += dt;
      if (this.fallT >= FALL_DUR) {
        this.phase = "chop";
        this.fallen = null;
        this.hazCd = Math.max(this.hazCd, 0.9);
        if (this.tree.kind === "ancient") {
          this.bannerText = "CÂY CỔ THỤ!";
          this.bannerColor = "#d9b8ff";
          this.bannerT = 0;
          this.env.sfx("spawn", 0.8);
        }
      }
    } else if (this.phase === "chop") {
      // thể lực cạn dần sau vài giây làm quen
      if (this.t > GRACE) {
        this.stamina -= lerp(this.cfg.drain[0], this.cfg.drain[1], u) * dt;
        if (this.stamina <= 0) {
          this.stamina = 0;
          this.finish("KIỆT SỨC!", "stamina");
          return;
        }
      }
      // vết khía phát sáng
      if (this.glowT > 0) this.glowT = Math.max(0, this.glowT - dt);
      else {
        this.glowCd -= dt;
        if (this.glowCd <= 0) {
          this.glowT = Math.max(1.6, this.period * 2.2);
          this.glowCd = this.env.rng.range(13, 19);
          this.env.sfx("upgrade", 0.35);
        }
      }
      this.stepHazards(dt, u);
    }
    if (!this.ended && this.t >= DURATION) this.finish("HẾT GIỜ!", "time");
  }

  private stepHazards(dt: number, u: number) {
    const rng = this.env.rng;
    this.hazCd -= dt;
    if (this.hazCd <= 0 && !this.hazards.some((h) => !h.landed) && !this.pending) {
      const side: Side = rng.chance(0.65) ? this.side : (-this.side as Side);
      this.spawnHazard(side);
      // độ khó cao: thỉnh thoảng rơi nối bên kia ngay sau đó, buộc phải đổi bên hai lần
      if (rng.chance(this.cfg.combo)) this.pending = { side: -side as Side, delay: 0.55 };
      this.hazCd = rng.range(this.cfg.gap[0], this.cfg.gap[1]) * lerp(1, 0.7, u);
    }
    if (this.pending) {
      this.pending.delay -= dt;
      if (this.pending.delay <= 0) {
        this.spawnHazard(this.pending.side);
        this.pending = null;
      }
    }
    for (const hz of this.hazards) {
      if (hz.landed) continue;
      hz.age += dt;
      hz.t -= dt;
      hz.leafT += dt;
      if (hz.leafT > 0.14) {
        hz.leafT = 0;
        const def = TREES[this.tree.kind];
        this.fx.burst(TREE_X + hz.side * (SIDE_DX + (Math.random() - 0.5) * 90), this.hangY() - 10, {
          n: 2, kind: "leaf", color: [def.leaf, lighten(def.leaf, 0.3)], speed: 90, angle: Math.PI / 2, spread: 1.4, gravity: 240, r: 8, life: 0.9, drag: 2,
        });
      }
      if (hz.t <= 0) this.land(hz);
    }
  }

  private spawnHazard(side: Side) {
    const kind = this.tree.kind === "pine" ? "cone" : this.env.rng.chance(0.35) ? "acorn" : "branch";
    this.hazards.push({
      side, t: this.cfg.warn, warn: this.cfg.warn, age: 0, kind, threat: side === this.side, landed: false, hit: false, after: 0, leafT: 0,
    });
    this.env.sfx("telegraph", 0.5);
  }

  private land(hz: Hazard) {
    const fx = this.fx;
    hz.landed = true;
    hz.t = 0;
    const x = TREE_X + hz.side * SIDE_DX;
    if (hz.side === this.side && this.hurtT <= 0) {
      // trúng: mất một tim, mất chuỗi, choáng nhẹ
      hz.hit = true;
      this.hearts -= 1;
      this.hitsTaken += 1;
      this.chain = 0;
      this.perfChain = 0;
      this.stamina = Math.max(1, this.stamina - 10);
      this.hurtT = 0.8;
      this.env.sfx("hurt", 0.9);
      fx.text(x, HERO_Y - 210, "TRÚNG CÀNH! −1 tim", K.red, 28, 1.1);
      fx.burst(x, HERO_Y - 150, { n: 12, kind: "chip", color: ["#9a6a48", "#6fbe5a", "#c98a4a"], speed: 340, gravity: 900, r: 8, life: 0.7 });
      fx.flash("#ff5a5a", 0.26);
      fx.shake(14, 0.36);
      if (this.hearts <= 0) this.finish("HẾT TIM!", "hearts");
      return;
    }
    if (hz.side === this.side) return; // đang choáng: không tính trúng cũng không tính né
    this.dodges += 1;
    const pts = this.addScore(hz.threat ? 25 : 12);
    this.env.sfx("thud", 0.55);
    fx.text(x, HERO_Y - 96, hz.threat ? `NÉ ĐẸP! +${pts}` : `+${pts}`, hz.threat ? K.great : K.cream, hz.threat ? 24 : 20, 0.9);
    fx.burst(x, HERO_Y, { n: 8, kind: "smoke", color: "#d9cfae", speed: 150, gravity: -30, r: 11, life: 0.5 });
    fx.shake(3, 0.12);
  }

  /** Bấm một bên: luôn sang (hoặc ở lại) bên đó, và chặt nếu nhịp gần nhất chưa dùng. */
  press(side: Side) {
    if (this.phase === "end" || this.done) return;
    const moved = side !== this.side;
    if (moved) {
      this.fx.burst(this.heroX, HERO_Y - 6, { n: 5, kind: "smoke", color: "#e6dcb8", speed: 110, gravity: -20, r: 9, life: 0.4 });
      this.side = side;
      this.env.sfx("whoosh", 0.35);
    }
    if (this.phase !== "chop") return;
    const next = this.beatT <= this.sinceBeat;
    const idx = next ? this.beatIndex + 1 : this.beatIndex;
    if (idx === this.usedBeat) {
      // nhịp này đã chặt rồi: chỉ đổi chỗ, không chặt thêm
      if (!moved && this.noticeT > 0.45) {
        this.noticeT = 0;
        this.env.sfx("tick", 0.3);
        this.fx.text(this.heroX, HERO_Y - 200, "Chờ nhịp…", "#d9cdb8", 18, 0.6);
      }
      return;
    }
    this.usedBeat = idx;
    const off = next ? this.beatT : this.sinceBeat;
    this.chop(off <= this.cfg.perf ? "perfect" : off <= this.cfg.good ? "good" : "miss");
  }

  private chop(judge: Judge) {
    const fx = this.fx;
    const tr = this.tree;
    const def = TREES[tr.kind];
    const side = this.side;
    const nx = TREE_X + side * def.w * 0.42;
    this.swing.start();
    this.swing.t = 0.22;
    this.chops += 1;
    this.kick = 1;
    const dealt = Math.min(judge === "perfect" ? 1.5 : judge === "good" ? 1 : 0.5, tr.hp);
    tr.hp -= dealt;
    if (side < 0) tr.cutL += dealt;
    else tr.cutR += dealt;
    this.stamina = Math.min(100, this.stamina + (judge === "perfect" ? 8.5 : judge === "good" ? 6 : 2));
    fx.burst(nx, NOTCH_Y, {
      n: judge === "perfect" ? 12 : judge === "good" ? 8 : 4, kind: "chip", color: [def.cut, darken(def.trunk, 0.1), lighten(def.cut, 0.3)],
      speed: judge === "miss" ? 200 : 360, angle: side < 0 ? Math.PI * 1.15 : -Math.PI * 0.15, spread: 1.5, gravity: 900, r: 7, life: 0.6,
    });
    if (judge === "miss") {
      // lệch nhịp: vẫn chặt nhưng yếu, không tăng chuỗi
      this.weaks += 1;
      this.perfChain = 0;
      this.addScore(4);
      this.env.sfx("thud", 0.5);
      fx.text(TREE_X + side * 150, NOTCH_Y - 130, "LỆCH NHỊP", K.miss, 22, 0.7);
      fx.shake(2, 0.1);
    } else {
      const perfect = judge === "perfect";
      this.chain += 1;
      this.bestChain = Math.max(this.bestChain, this.chain);
      if (perfect) {
        this.perfects += 1;
        this.perfChain += 1;
        this.bestPerfChain = Math.max(this.bestPerfChain, this.perfChain);
      } else this.perfChain = 0;
      const pts = this.addScore((perfect ? 30 : 15) * this.mult + (perfect ? 4 * Math.min(this.perfChain, 15) : 0));
      judgePop(fx, TREE_X + side * 150, NOTCH_Y - 130, judge);
      fx.text(TREE_X + side * 60, NOTCH_Y - 60, `+${pts}`, perfect ? K.goldLight : K.cream, perfect ? 28 : 22, 0.8);
      fx.shake(perfect ? 5 : 3, 0.12);
      this.env.sfx("chop", perfect ? 0.85 : 0.65);
      if (perfect) {
        fx.ring(TREE_X, NOTCH_Y, K.perfect, RIM_R, RIM_R + 70, 0.3, 6);
        this.env.note(SCALE[Math.min(SCALE.length - 1, this.perfChain)] - 5, 0.14, 0.12);
      } else this.env.note(-5, 0.1, 0.06);
      // chuỗi Hoàn Hảo đủ 10: Vỏ Cây Phép
      if (perfect && this.perfChain % 10 === 0 && this.give("magic_bark", 1, nx, NOTCH_Y) > 0) {
        fx.text(TREE_X, NOTCH_Y - 190, "VỎ CÂY PHÉP!", "#c8f08a", 30, 1.3);
        fx.burst(TREE_X, NOTCH_Y, { n: 14, kind: "star", color: ["#c8f08a", "#ffffff"], speed: 360, gravity: 260, r: 9, life: 1 });
        this.env.sfx("upgrade", 0.7);
      }
      if (this.chain % 10 === 0) {
        fx.text(TREE_X, 220, `CHUỖI ${this.chain}!`, K.goldLight, 30, 1);
        fx.ring(TREE_X, NOTCH_Y, K.goldLight, 40, 220, 0.5, 6);
      }
      // chuỗi dài gọi ra cây cổ thụ
      if (this.chain % ANCIENT_EVERY === 0 && !this.ancientQueued && this.ancientSpawned < WOOD_CAPS.ancient_wood) {
        this.ancientQueued = true;
        fx.text(TREE_X, 180, "Cây cổ thụ đang tới!", "#d9b8ff", 26, 1.4);
        this.env.sfx("spawn", 0.6);
      }
      // vết khía đang phát sáng: Thu Hoạch Chí Mạng, rơi gấp đôi gỗ của cây này
      if (this.glowT > 0) {
        this.glowT = 0;
        this.crits += 1;
        const n = this.give("wood", def.wood, nx, NOTCH_Y);
        this.addScore(30);
        fx.text(TREE_X, NOTCH_Y - 230, n > 0 ? `THU HOẠCH CHÍ MẠNG! +${n} Gỗ` : "THU HOẠCH CHÍ MẠNG!", "#ffb347", 30, 1.2);
        fx.burst(TREE_X, NOTCH_Y, { n: 16, kind: "spark", color: ["#ffe58a", "#ffffff"], speed: 420, gravity: 240, r: 10, life: 0.8 });
        fx.flash("#ffe9b0", 0.2);
        fx.shake(8, 0.2);
        this.env.sfx("crit", 0.8);
      }
    }
    if (tr.hp <= 1e-6) this.fell(judge);
  }

  private fell(judge: Judge) {
    const fx = this.fx;
    const tr = this.tree;
    const def = TREES[tr.kind];
    const rng = this.env.rng;
    this.trees += 1;
    this.addScore(def.bonus);
    const n = this.give("wood", def.wood, TREE_X, NOTCH_Y - 40);
    let text = `CÂY ĐỔ! +${n} Gỗ`;
    if (tr.kind === "ancient") {
      this.ancients += 1;
      const a = this.give("ancient_wood", 1, TREE_X, NOTCH_Y - 80);
      text = a > 0 ? "CỔ THỤ ĐỔ! +1 Gỗ Cổ Thụ" : "CỔ THỤ ĐỔ!";
      this.bannerText = "ĐỐN HẠ CỔ THỤ!";
      this.bannerColor = "#d9b8ff";
      this.bannerT = 0;
      fx.flash("#e2c8ff", 0.3);
      this.env.sfx("fanfare", 0.6);
    } else if (this.trees % 5 === 0) {
      this.bannerText = `${this.trees} CÂY!`;
      this.bannerColor = K.goldLight;
      this.bannerT = 0;
      this.env.sfx("waveClear", 0.5);
    }
    if (rng.chance(0.12) && this.give("herb", 1, TREE_X + 40, GROUND_Y - 10) > 0) fx.text(TREE_X + 90, GROUND_Y - 40, "+1 Thảo Dược", "#b6f0a0", 20, 1);
    if (tr.flower) {
      if (judge === "perfect" && this.give("nature_essence", 1, TREE_X, NOTCH_Y - 200) > 0) {
        fx.text(TREE_X, 150, "TINH CHẤT THIÊN NHIÊN!", "#9ff0c0", 32, 1.5);
        fx.burst(TREE_X, 260, { n: 22, kind: "star", color: ["#9ff0c0", "#ffffff"], speed: 420, gravity: 200, r: 10, life: 1.2 });
        this.env.sfx("upgrade", 0.85);
      } else fx.text(TREE_X, 150, "Hoa linh tàn mất…", "#b9c8c0", 22, 1.2);
    }
    fx.text(TREE_X, NOTCH_Y - 150, text, K.cream, 28, 1.1);
    const top = GROUND_Y - TRUNK_H;
    fx.burst(TREE_X, top - 40, {
      n: tr.kind === "ancient" ? 44 : 26, kind: "leaf", color: [def.leaf, lighten(def.leaf, 0.3), darken(def.leaf, 0.15)],
      speed: 380, gravity: 300, r: 10, life: 1.3, drag: 2,
    });
    fx.burst(TREE_X, NOTCH_Y, { n: 14, kind: "chip", color: [def.cut, def.trunk], speed: 460, gravity: 900, r: 9, life: 0.8 });
    fx.shake(tr.kind === "ancient" ? 16 : 9, tr.kind === "ancient" ? 0.5 : 0.3);
    this.env.sfx("thud", 0.9);
    this.env.sfx("explode", 0.3);
    // cây đổ kéo theo cành đang rơi: hết nguy hiểm cho tới cây kế tiếp
    this.hazards = this.hazards.filter((h) => h.landed);
    this.pending = null;
    this.fallen = tr;
    this.fallDir = -this.side as Side;
    this.fallT = 0;
    this.phase = "fall";
    this.tree = this.makeTree();
    this.beatT = FALL_DUR + this.period * 0.45;
    this.sinceBeat = 99;
    this.usedBeat = this.beatIndex;
  }

  /** Cộng điểm đã nhân hệ số độ khó; trả về số điểm thực cộng. */
  private addScore(base: number) {
    const pts = Math.round(base * this.cfg.score);
    this.score += pts;
    return pts;
  }

  private give(mat: MatId, n: number, x: number, y: number) {
    const have = this.loot[mat] ?? 0;
    const add = Math.min(n, (WOOD_CAPS[mat] ?? 99) - have);
    if (add <= 0) return 0;
    this.loot[mat] = have + add;
    for (let i = 0; i < Math.min(add, 3); i++) {
      if (this.flyers.length > 20) this.flyers.shift();
      this.flyers.push({ mat, sx: x + i * 18, sy: y - i * 12, t: -i * 0.08, dur: 0.6 });
    }
    return add;
  }

  private finish(text: string, reason: string) {
    if (this.phase === "end") return;
    this.phase = "end";
    this.reason = reason;
    this.endT = 1.5;
    this.hazards = this.hazards.filter((h) => h.landed);
    this.pending = null;
    const ok = this.hearts > 0 && this.trees >= 3;
    if (reason === "time" && this.hearts > 0) {
      const bonus = this.addScore(this.hearts * 40);
      this.fx.text(STAGE_W / 2, 300, `Còn ${this.hearts} tim: +${bonus}`, K.goldLight, 26, 1.3);
    }
    this.bannerText = text;
    this.bannerColor = reason === "time" ? K.goldLight : K.red;
    this.bannerT = 0;
    this.env.sfx(ok ? "fanfare" : "fail", 0.7);
  }

  finishEarly() {
    if (this.done) return;
    if (this.phase !== "end") this.reason = "quit";
    this.phase = "end";
    this.done = true;
  }

  outcome(): MiniOutcome {
    const g = (m: MatId) => this.loot[m] ?? 0;
    const wood = g("wood") + g("ancient_wood");
    return {
      score: Math.round(this.score),
      success: this.hearts > 0 && this.trees >= 3,
      stats: [
        { label: "Cây đã đốn", value: this.ancients ? `${this.trees} (${this.ancients} cổ thụ)` : String(this.trees) },
        { label: "Nhát Hoàn Hảo", value: this.chops ? `${this.perfects}/${this.chops}` : "—" },
        { label: "Chuỗi dài nhất", value: String(this.bestChain) },
        { label: "Né cành rơi", value: `${this.dodges}/${this.dodges + this.hitsTaken}` },
        { label: "Gỗ thu được", value: String(wood) },
      ],
      loot: { ...this.loot },
      events: [{ type: "wood", n: wood }],
      detail: {
        trees: this.trees, ancients: this.ancients, perfects: this.perfects, chops: this.chops, bestChain: this.bestChain,
        bestPerfectChain: this.bestPerfChain, crits: this.crits, dodges: this.dodges, hitsTaken: this.hitsTaken,
        heartsLeft: Math.max(0, this.hearts), reason: this.reason, time: Math.round(this.t * 10) / 10,
      },
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  /** Độ cao mép dưới tán lá, nơi cành treo trước khi rơi. */
  private hangY() {
    return GROUND_Y - TRUNK_H + 66 * TREES[this.tree.kind].s;
  }

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    const falling = this.phase === "fall" && this.fallen;
    const fu = falling ? clamp01(this.fallT / FALL_DUR) : 0;
    const slide = falling ? ease.inOutQuad(clamp01((fu - 0.3) / 0.7)) : 0;
    const scroll = (this.trees - (falling ? 1 - slide : 0)) * 300;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintForest(ctx, padView(view, SHAKE_PAD), time, scroll);
    this.drawPile(ctx);

    // vùng nguy hiểm trên mặt đất: bóng lớn dần
    for (const hz of this.hazards) {
      if (hz.landed) continue;
      const k = clamp01(1 - hz.t / hz.warn);
      const x = TREE_X + hz.side * SIDE_DX;
      ctx.fillStyle = `rgba(60,24,30,${0.14 + 0.3 * k})`;
      ellipsePath(ctx, x, HERO_Y + 4, lerp(22, 74, k), lerp(8, 22, k));
      ctx.fill();
      ctx.strokeStyle = alpha("#ff5a5a", 0.35 + 0.5 * k * pulse(time, 22, 0.4, 1));
      ctx.lineWidth = 4;
      ellipsePath(ctx, x, HERO_Y + 4, lerp(30, 84, k), lerp(11, 26, k));
      ctx.stroke();
    }
    // chỗ đứng hai bên + phím
    for (const s of [-1, 1] as Side[]) {
      const x = TREE_X + s * SIDE_DX;
      ctx.globalAlpha = s === this.side ? 0.9 : 0.5;
      keycap(ctx, x - 13, HERO_Y + 44, s < 0 ? "A" : "D", 26);
      ctx.globalAlpha = 1;
    }

    // cây: gốc cũ trượt đi, cây mới trượt vào
    const shakeHz = this.hazards.find((h) => !h.landed);
    if (falling && this.fallen) {
      this.drawTree(ctx, this.fallen, TREE_X - slide * 760, time, { fall: fu, fallDir: this.fallDir });
      this.drawTree(ctx, this.tree, TREE_X + (1 - slide) * 760, time, {});
    } else {
      this.drawTree(ctx, this.tree, TREE_X, time, {
        shake: shakeHz ? shakeHz.side : 0, shakeAmp: shakeHz ? 2 + 5 * clamp01(1 - shakeHz.t / shakeHz.warn) : 0,
        glow: this.glowT > 0 ? 1 : 0, kick: this.kick * this.side,
      });
    }

    this.drawHeroFig(ctx, time, slide);
    if (this.phase === "chop") this.drawRing(ctx, TREE_X, 1);
    else if (falling && slide > 0.5) this.drawRing(ctx, TREE_X + (1 - slide) * 760, (slide - 0.5) * 2);
    for (const hz of this.hazards) this.drawHazard(ctx, hz, time);
    this.drawFlyers(ctx);
    fx.draw(ctx);
    ctx.restore();

    paintVignette(ctx, view, 0.26);

    // HUD
    hudTop(ctx, view, time, {
      score: this.score, timeLeft: this.timeLeft, timeTotal: DURATION, combo: this.chain,
      mult: Math.round(this.mult * 10) / 10, hearts: Math.max(0, this.hearts), heartsMax: 3,
    });
    const low = this.stamina < 28;
    label(ctx, "THỂ LỰC", STAGE_W / 2 - 162, 100, { size: 13, align: "right", color: low ? K.red : "#f3dcc0", weight: 700, lw: 3 });
    meter(ctx, STAGE_W / 2 - 150, 93, 300, 14, this.stamina / 100, {
      color: low ? (Math.sin(time * 14) > 0 ? K.red : "#ffb0a0") : this.stamina < 55 ? K.gold : K.green,
    });
    this.drawLoot(ctx);
    if (this.t < 7 && this.phase !== "end") {
      ctx.globalAlpha = clamp01((7 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 26, [["A / ←", "Chặt bên trái"], ["D / →", "Chặt bên phải"]]);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / 1.3, {
      color: this.bannerColor, y: this.phase === "end" ? undefined : 250, size: this.phase === "end" ? 76 : 56,
      sub: this.phase === "end" ? `Đốn được ${this.trees} cây` : undefined,
    });
    fx.drawFlash(ctx, view);
  }

  private paintForest(ctx: Ctx, view: MiniView, time: number, scroll: number) {
    const vw = view.right - view.left;
    paintSky(ctx, view, [[0, "#bfe6d2"], [0.55, "#e2f2c6"], [1, "#f6efc4"]], view.top, 480);
    paintSun(ctx, 1010, 168, 56, "#fffbe0", "#fff0b0");
    paintHills(ctx, view, { baseY: 404, amp: 36, color: "#bfe2a8", seed: 2, wave: 340, shift: scroll * 0.06 });
    paintTreeline(ctx, view, { baseY: 462, color: "#9ad094", seed: 4, size: 100, pines: 0.4, shift: scroll * 0.14 });
    paintTreeline(ctx, view, { baseY: 524, color: "#7abf7e", light: "#93d494", seed: 8, size: 150, pines: 0.3, shift: scroll * 0.28 });
    // thân cây hậu cảnh: hai lớp, trôi chậm hơn tiền cảnh
    const trunks = (shift: number, gap: number, w0: number, color: string, seed: number) => {
      const i0 = Math.floor((view.left + shift) / gap) - 1;
      const i1 = Math.ceil((view.right + shift) / gap) + 1;
      for (let i = i0; i <= i1; i++) {
        const x = i * gap - shift + (hash(seed + i * 1.9) - 0.5) * gap * 0.5;
        const w = w0 * (0.8 + hash(seed + i * 3.3) * 0.5);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.5, view.top - 4);
        ctx.lineTo(x + w * 0.5, view.top - 4);
        ctx.lineTo(x + w * 0.56, GROUND_Y - 64);
        ctx.quadraticCurveTo(x + w * 0.62, GROUND_Y - 44, x + w * 0.9, GROUND_Y - 36);
        ctx.lineTo(x - w * 0.9, GROUND_Y - 36);
        ctx.quadraticCurveTo(x - w * 0.62, GROUND_Y - 44, x - w * 0.56, GROUND_Y - 64);
        ctx.closePath();
        ctx.fill();
      }
    };
    trunks(scroll * 0.42, 214, 30, "#86b584", 3);
    trunks(scroll * 0.62, 348, 54, "#6f9f6c", 7);
    paintRays(ctx, view, time, "rgba(255,244,190,0.08)", 5);
    // mặt đất + lối mòn dưới gốc
    paintGround(ctx, view, GROUND_Y - 38, "#aadb7e", "#69a856", "#c8ef9a");
    ctx.fillStyle = "rgba(222,198,150,0.55)";
    ellipsePath(ctx, TREE_X, GROUND_Y + 22, 300, 40);
    ctx.fill();
    paintTufts(ctx, view, { y0: GROUND_Y - 24, y1: Math.max(view.bottom, STAGE_H), n: 46, seed: 5, color: "#5fa552", light: "#cdf0a0" });
    // hoa và nấm nhỏ trôi theo bước chân
    const span = vw + 120;
    for (let i = 0; i < 16; i++) {
      const bx = hash(i * 2.7 + 1) * span;
      const x = view.left - 60 + ((((bx - scroll) % span) + span) % span);
      const y = GROUND_Y + 34 + hash(i * 5.3) * 96;
      if (Math.abs(x - TREE_X) < 230 && y < GROUND_Y + 70) continue;
      if (i % 3 === 0) {
        roundRectPath(ctx, x - 3, y - 12, 6, 12, 2);
        ink(ctx, "#fff3d6", 2);
        ctx.beginPath();
        ctx.arc(x, y - 12, 10, Math.PI, 0);
        ctx.closePath();
        ink(ctx, "#ff8a7a", 2.4);
      } else {
        const c = i % 3 === 1 ? "#fff6c2" : "#ffc2dc";
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * TAU + i;
          ellipsePath(ctx, x + Math.cos(a) * 5, y - 8 + Math.sin(a) * 5, 4, 4);
          ctx.fillStyle = c;
          ctx.fill();
        }
        ellipsePath(ctx, x, y - 8, 3, 3);
        ctx.fillStyle = "#f2c14e";
        ctx.fill();
      }
    }
    // vòm lá phía trên (kéo kín lên mép trên của view)
    const leafRow = (shift: number, y: number, r: number, color: string, seed: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(view.left, view.top - 2, vw, y - view.top);
      const gap = r * 1.25;
      const i0 = Math.floor((view.left + shift) / gap) - 1;
      const i1 = Math.ceil((view.right + shift) / gap) + 1;
      for (let i = i0; i <= i1; i++) {
        ctx.beginPath();
        ctx.arc(i * gap - shift, y + (hash(seed + i) - 0.5) * r * 0.5, r * (0.8 + hash(seed + i * 2.3) * 0.4), 0, TAU);
        ctx.fill();
      }
    };
    leafRow(scroll * 0.5, 56, 58, "#4f9e5c", 3);
    leafRow(scroll * 0.75, 22, 52, "#63b468", 9);
    paintMotes(ctx, view, time, 16, "#fffbd0", 3);
  }

  /** Đống gỗ lớn dần theo số gỗ thu được. */
  private drawPile(ctx: Ctx) {
    const wood = this.loot.wood ?? 0;
    const anc = this.loot.ancient_wood ?? 0;
    const n = Math.min(26, Math.ceil(wood / 2)) + anc;
    if (n <= 0) return;
    ctx.fillStyle = "rgba(40,30,20,0.22)";
    ellipsePath(ctx, PILE_X, PILE_Y + 6, 120, 14);
    ctx.fill();
    const r = 15;
    let row = 0;
    let inRow = 0;
    let rowLen = 7;
    for (let i = 0; i < n; i++) {
      if (inRow >= rowLen) {
        row += 1;
        inRow = 0;
        rowLen = Math.max(1, rowLen - 1);
      }
      const x = PILE_X + (inRow - (rowLen - 1) / 2) * (r * 2 + 1);
      const y = PILE_Y - r - row * (r * 1.72);
      const isAnc = i >= n - anc;
      const last = i === n - 1 ? this.pileBump : 0;
      drawLogEnd(ctx, x, y - last * 8, r, isAnc ? MAT_BY_ID.ancient_wood.color : "#b97c46", isAnc ? "#e2c8ff" : "#f2cf9a");
      inRow += 1;
    }
  }

  private drawTree(
    ctx: Ctx, tr: Tree, x: number, time: number,
    o: { fall?: number; fallDir?: Side; shake?: number; shakeAmp?: number; glow?: number; kick?: number },
  ) {
    const def = TREES[tr.kind];
    const w = def.w;
    const s = def.s;
    const base = GROUND_Y + 10;
    const top = GROUND_Y - TRUNK_H;
    const fall = o.fall ?? 0;
    const anc = tr.kind === "ancient";
    ctx.fillStyle = "rgba(40,30,30,0.2)";
    ellipsePath(ctx, x, base, w * 1.5, 16);
    ctx.fill();
    // gốc + rễ (ở lại sau khi cây đổ)
    ctx.beginPath();
    ctx.moveTo(x - w * 0.86, base);
    ctx.quadraticCurveTo(x - w * 0.54, base - 22, x - w * 0.5, NOTCH_Y + 22);
    ctx.lineTo(x + w * 0.5, NOTCH_Y + 22);
    ctx.quadraticCurveTo(x + w * 0.54, base - 22, x + w * 0.86, base);
    ctx.closePath();
    ink(ctx, def.trunk, 4);
    if (fall > 0) {
      ellipsePath(ctx, x, NOTCH_Y + 22, w * 0.5, 10);
      ink(ctx, def.cut, 3);
      ellipsePath(ctx, x, NOTCH_Y + 22, w * 0.26, 5);
      ctx.strokeStyle = alpha(darken(def.cut, 0.3), 0.7);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.save();
    if (fall > 0) {
      // bản lề ở mép thân phía cây đổ
      const hx = x + (o.fallDir ?? 1) * w * 0.5;
      ctx.translate(hx, NOTCH_Y + 22);
      ctx.rotate((o.fallDir ?? 1) * ease.inQuad(fall) * 1.5);
      ctx.translate(-hx, -(NOTCH_Y + 22));
      ctx.globalAlpha = 1 - clamp01((fall - 0.7) / 0.3);
    } else if (o.kick) {
      ctx.translate(x, base);
      ctx.rotate(Math.sin(Math.abs(o.kick) * 9) * o.kick * 0.012);
      ctx.translate(-x, -base);
    }
    // thân
    ctx.beginPath();
    ctx.moveTo(x - w * 0.5, NOTCH_Y + 22);
    ctx.lineTo(x - w * 0.4, top);
    ctx.lineTo(x + w * 0.4, top);
    ctx.lineTo(x + w * 0.5, NOTCH_Y + 22);
    ctx.closePath();
    ink(ctx, def.trunk, 4);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = alpha(darken(def.trunk, 0.35), 0.28);
    ctx.fillRect(x + w * 0.12, top, w * 0.5, NOTCH_Y - top + 30);
    ctx.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      const bx = x + (hash(tr.seed + i * 2.1) - 0.5) * w * 0.7;
      const by = top + 30 + hash(tr.seed + i * 4.3) * (TRUNK_H - 130);
      ctx.beginPath();
      if (tr.kind === "birch") {
        ctx.moveTo(bx - 9, by);
        ctx.lineTo(bx + 9, by + 2);
        ctx.strokeStyle = "#5a4a48";
        ctx.lineWidth = 4;
      } else if (anc) {
        ctx.arc(bx, by, 7, 0.4, 4.6);
        ctx.strokeStyle = alpha("#e8d0ff", 0.5 + 0.4 * Math.sin(time * 2.4 + i));
        ctx.lineWidth = 3;
      } else {
        ctx.moveTo(bx, by - 12);
        ctx.quadraticCurveTo(bx + 4, by, bx, by + 12);
        ctx.strokeStyle = alpha(darken(def.trunk, 0.4), 0.55);
        ctx.lineWidth = 3;
      }
      ctx.stroke();
    }
    ctx.restore();
    // vết khía hai bên sâu dần
    const reach = w * 0.86;
    for (const sd of [-1, 1]) {
      const cut = sd < 0 ? tr.cutL : tr.cutR;
      if (cut <= 0) continue;
      const depth = Math.max(8, (cut / tr.max) * reach);
      const ex = x + sd * w * 0.47;
      ctx.beginPath();
      ctx.moveTo(ex + sd * 3, NOTCH_Y - 20 - depth * 0.12);
      ctx.lineTo(ex - sd * depth, NOTCH_Y);
      ctx.lineTo(ex + sd * 3, NOTCH_Y + 20);
      ctx.closePath();
      ink(ctx, def.cut, 3);
    }
    if (o.glow) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, NOTCH_Y, 120 + 14 * Math.sin(time * 9), "#ffd34d", 0.75);
      ctx.restore();
      roundRectPath(ctx, x - w * 0.5, NOTCH_Y - 24, w, 48, 10);
      ctx.strokeStyle = alpha("#fff3b0", 0.6 + 0.4 * Math.sin(time * 12));
      ctx.lineWidth = 5;
      ctx.stroke();
      for (let i = 0; i < 4; i++) sparkle(ctx, x + Math.cos(time * 3 + i * 1.6) * w * 0.7, NOTCH_Y + Math.sin(time * 4 + i * 2.1) * 30, 9, "#ffffff", time * 2);
    }
    // tán lá
    const sh = o.shake ?? 0;
    const amp = o.shakeAmp ?? 0;
    const jx = (dx: number) => (sh !== 0 && dx * sh > 30 ? Math.sin(time * 46 + dx) * amp : 0);
    const jy = (dx: number) => (sh !== 0 && dx * sh > 30 ? Math.cos(time * 39 + dx) * amp * 0.6 : 0);
    if (tr.kind === "pine") {
      for (let i = 0; i < 4; i++) {
        const ty = top + 70 - i * 92;
        const hw = (158 - i * 30) * s;
        const ox = sh !== 0 ? Math.sin(time * 46 + i) * amp * 0.7 : 0;
        ctx.beginPath();
        ctx.moveTo(x + ox * 0.3, ty - 150 * s);
        ctx.quadraticCurveTo(x + hw * 0.5 + ox, ty - 40, x + hw + (sh > 0 ? ox * 2 : 0), ty);
        ctx.quadraticCurveTo(x, ty + 26, x - hw + (sh < 0 ? ox * 2 : 0), ty);
        ctx.quadraticCurveTo(x - hw * 0.5 + ox, ty - 40, x + ox * 0.3, ty - 150 * s);
        ctx.closePath();
        ink(ctx, i % 2 ? lighten(def.leaf, 0.08) : def.leaf, 4);
        ctx.fillStyle = alpha(lighten(def.leaf, 0.5), 0.45);
        ellipsePath(ctx, x - hw * 0.3, ty - 50 * s, hw * 0.22, 12, -0.5);
        ctx.fill();
      }
    } else {
      const lobes: [number, number, number][] = [[0, -66, 130], [-130, -24, 98], [130, -24, 98], [-64, -150, 88], [72, -146, 92], [4, -196, 72]];
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 8;
      for (const [dx, dy, r] of lobes) {
        ctx.beginPath();
        ctx.arc(x + dx * s + jx(dx), top + dy * s + jy(dx), r * s, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = def.leaf;
      for (const [dx, dy, r] of lobes) {
        ctx.beginPath();
        ctx.arc(x + dx * s + jx(dx), top + dy * s + jy(dx), r * s, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = alpha(darken(def.leaf, 0.3), 0.3);
      for (const [dx, dy, r] of [[-110, 10, 60], [116, 12, 62], [0, 24, 76]]) {
        ctx.beginPath();
        ctx.arc(x + dx * s + jx(dx), top + dy * s + jy(dx), r * s, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = alpha(lighten(def.leaf, 0.5), 0.7);
      for (const [dx, dy, r] of [[-54, -176, 34], [60, -120, 26], [-128, -60, 26], [10, -230, 22]]) {
        ctx.beginPath();
        ctx.arc(x + dx * s + jx(dx), top + dy * s + jy(dx), r * s, 0, TAU);
        ctx.fill();
      }
      if (anc) {
        for (let i = 0; i < 6; i++) {
          const tw = Math.sin(time * 2.2 + i * 1.4);
          if (tw > 0.2) sparkle(ctx, x + (hash(tr.seed + i) - 0.5) * 330, top - 40 - hash(tr.seed + i * 3) * 200, 6 + 8 * tw, "#f0e4ff", time);
        }
      }
    }
    // hoa linh phát sáng trên thân
    if (tr.flower) {
      const fy = top + 96;
      const fxp = x + w * 0.2;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, fxp, fy, 70 + 10 * Math.sin(time * 4), "#7fe0a0", 0.8);
      ctx.restore();
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * TAU + time * 0.6;
        ellipsePath(ctx, fxp + Math.cos(a) * 13, fy + Math.sin(a) * 13, 11, 7, a);
        ink(ctx, "#eafff0", 2.2);
      }
      ellipsePath(ctx, fxp, fy, 8, 8);
      ink(ctx, "#7fe0a0", 2.2);
      sparkle(ctx, fxp + 22, fy - 20, 8 * pulse(time, 6, 0.5, 1), "#ffffff", time);
    }
    ctx.restore();
  }

  private drawHeroFig(ctx: Ctx, time: number, slide: number) {
    const ended = this.phase === "end";
    const ok = this.hearts > 0 && this.trees >= 3;
    const face = this.side < 0 ? 0.22 : Math.PI - 0.22;
    const blink = this.hurtT > 0 && Math.sin(time * 40) > 0;
    const eu = clamp01(1 - this.endT / 1.5);
    if (ended && this.hearts <= 0) {
      drawHero(ctx, this.env, this.heroX, HERO_Y, { scale: 2.3, angle: face, time, tool: "axe", anim: "death", u: eu });
    } else if (ended && ok) {
      drawHero(ctx, this.env, this.heroX, HERO_Y, { scale: 2.3, angle: Math.PI / 2, time, tool: "axe", anim: "victory", u: eu });
    } else if (this.hurtT > 0.45) {
      drawHero(ctx, this.env, this.heroX, HERO_Y, { scale: 2.3, angle: face, time, tool: "axe", anim: "hit", u: clamp01((0.8 - this.hurtT) / 0.35), flash: 0.5 });
    } else if (slide > 0.02 && slide < 0.98 && !this.swing.active) {
      drawHero(ctx, this.env, this.heroX, HERO_Y, { scale: 2.3, angle: 0.12, time, tool: "axe", anim: "run" });
    } else {
      drawHero(ctx, this.env, this.heroX, HERO_Y, {
        scale: 2.3, angle: face, time, tool: "axe", anim: this.swing.active ? "chop" : "idle", u: this.swing.u,
        face: this.perfChain >= 5 ? "happy" : undefined, alpha: blink ? 0.55 : 1,
      });
    }
  }

  /** Vòng nhịp co lại về viền vàng ở gốc cây. */
  private drawRing(ctx: Ctx, x: number, a: number) {
    const used = !this.beatFree;
    const k = clamp01(this.beatT / this.period);
    const near = this.beatT <= this.cfg.perf || this.sinceBeat <= this.cfg.perf;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, NOTCH_Y, RIM_R, 0, TAU);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 9 + this.rimFlash * 4;
    ctx.stroke();
    ctx.strokeStyle = near ? "#ffffff" : K.gold;
    ctx.lineWidth = 5 + this.rimFlash * 4;
    ctx.stroke();
    ctx.globalAlpha = a * (used ? 0.3 : 0.35 + 0.65 * (1 - k));
    ctx.beginPath();
    ctx.arc(x, NOTCH_Y, RIM_R + (RING_R - RIM_R) * k, 0, TAU);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = used ? "#b9b2a6" : "#ffffff";
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawHazard(ctx: Ctx, hz: Hazard, time: number) {
    const x = TREE_X + hz.side * SIDE_DX;
    const hang = this.hangY();
    const headY = HERO_Y - 176;
    let y = hang;
    let rot = 0;
    let a = 1;
    if (!hz.landed) {
      if (hz.t > HAZ_FALL) {
        const k = clamp01(hz.age / Math.max(0.01, hz.warn - HAZ_FALL));
        y = hang + Math.sin(time * 44) * (1.5 + 3.5 * k);
        rot = Math.sin(time * 31) * (0.06 + 0.16 * k);
        a = clamp01(hz.age / 0.12);
      } else {
        const u = 1 - hz.t / HAZ_FALL;
        y = lerp(hang, headY, ease.inQuad(u));
        rot = u * 1.1 * hz.side;
      }
      // dấu ! báo trước
      const by = hang - 54;
      const pop = 1 + 0.14 * Math.sin(time * 16);
      ctx.beginPath();
      ctx.arc(x, by, 19 * pop, 0, TAU);
      ink(ctx, "#ff6b5a", 3.4);
      label(ctx, "!", x, by + 1, { size: 26 * pop, color: "#ffffff", lw: 4 });
    } else {
      if (hz.hit) {
        y = headY + hz.after * 260;
        rot = hz.side * (1.1 + hz.after * 6);
      } else {
        const u = clamp01(hz.after / 0.13);
        y = lerp(headY, HERO_Y - 8, u) - Math.sin(clamp01((hz.after - 0.13) / 0.2) * Math.PI) * 16;
        rot = hz.side * 1.4;
      }
      a = 1 - clamp01((hz.after - 0.3) / 0.3);
    }
    if (a <= 0) return;
    const leaf = TREES[this.tree.kind].leaf;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (hz.kind === "branch") {
      roundRectPath(ctx, -44, -8, 88, 16, 8);
      ink(ctx, "#8a5a3c", 3.2);
      roundRectPath(ctx, 6, -24, 12, 22, 5);
      ink(ctx, "#8a5a3c", 3);
      for (const [lx, ly, lr] of [[-40, -10, 16], [44, -6, 18], [14, -30, 15]]) {
        ellipsePath(ctx, lx, ly, lr, lr * 0.62, lx * 0.02);
        ink(ctx, leaf, 2.6);
      }
    } else if (hz.kind === "acorn") {
      ellipsePath(ctx, 0, 6, 19, 23);
      ink(ctx, "#c98a4a", 3.2);
      ctx.beginPath();
      ctx.ellipse(0, -8, 23, 15, 0, Math.PI, 0);
      ctx.closePath();
      ink(ctx, "#7a4f38", 3.2);
      roundRectPath(ctx, -3, -31, 6, 10, 2);
      ink(ctx, "#7a4f38", 2.4);
    } else {
      ellipsePath(ctx, 0, 0, 18, 27);
      ink(ctx, "#9a6a48", 3.2);
      ctx.strokeStyle = alpha(OUTLINE, 0.6);
      ctx.lineWidth = 2.2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(0, i * 9 - 8, 15, 0.5, Math.PI - 0.5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFlyers(ctx: Ctx) {
    for (const f of this.flyers) {
      if (f.t < 0) continue;
      const u = ease.inOutQuad(clamp01(f.t / f.dur));
      const x = lerp(f.sx, PILE_X, u);
      const y = lerp(f.sy, PILE_Y - 60, u) - Math.sin(u * Math.PI) * 170;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(u * 5);
      drawWoodMat(ctx, f.mat, 0, 0, 15 + Math.sin(u * Math.PI) * 7);
      ctx.restore();
    }
  }

  private drawLoot(ctx: Ctx) {
    const rows = LOOT_ORDER.filter((m) => m === "wood" || (this.loot[m] ?? 0) > 0);
    // tên dài (Tinh Chất Thiên Nhiên) thì nới bảng sang trái cho khỏi đè lên số
    const w = Math.max(190, ...rows.map((m) => 70 + MAT_BY_ID[m].name.length * 8.4));
    const x0 = STAGE_W - 18 - w;
    darkPanel(ctx, x0, 88, w, 14 + rows.length * 30, 16);
    rows.forEach((m, i) => {
      const y = 110 + i * 30;
      const b = this.rowBump[m] ?? 0;
      drawWoodMat(ctx, m, x0 + 24, y, 11 + b * 4);
      label(ctx, MAT_BY_ID[m].name, x0 + 44, y + 1, { size: 14, align: "left", weight: 700, lw: 3 });
      label(ctx, String(this.loot[m] ?? 0), x0 + w - 14, y + 1, { size: 17 + b * 5, align: "right", color: b > 0 ? K.goldLight : K.cream, lw: 3.4 });
    });
  }
}

/* ------------------------------ hình vẽ phụ ------------------------------ */

/** Đầu khúc gỗ nhìn thẳng: vỏ + mặt cắt có vân. */
function drawLogEnd(ctx: Ctx, x: number, y: number, r: number, bark: string, face: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ink(ctx, bark, 2.6);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, 0, TAU);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.36, 0, TAU);
  ctx.strokeStyle = alpha(darken(face, 0.35), 0.7);
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** Icon nguyên liệu đốn gỗ: khúc gỗ, lá thảo dược, vỏ cây phép, giọt tinh chất. */
function drawWoodMat(ctx: Ctx, mat: MatId, x: number, y: number, r: number) {
  const def = MAT_BY_ID[mat];
  if (mat === "wood" || mat === "ancient_wood") {
    roundRectPath(ctx, x - r * 1.1, y - r * 0.6, r * 2.1, r * 1.2, r * 0.5);
    ink(ctx, def.color, Math.max(1.6, r * 0.16));
    ellipsePath(ctx, x + r * 0.8, y, r * 0.42, r * 0.6);
    ink(ctx, def.accent, Math.max(1.4, r * 0.14));
  } else if (mat === "herb") {
    ellipsePath(ctx, x - r * 0.35, y, r * 0.7, r * 0.36, -0.8);
    ink(ctx, def.color, Math.max(1.6, r * 0.16));
    ellipsePath(ctx, x + r * 0.35, y - r * 0.1, r * 0.75, r * 0.38, 0.7);
    ink(ctx, lighten(def.color, 0.2), Math.max(1.6, r * 0.16));
  } else if (mat === "magic_bark") {
    roundRectPath(ctx, x - r * 0.7, y - r * 0.9, r * 1.4, r * 1.8, r * 0.3);
    ink(ctx, def.color, Math.max(1.6, r * 0.16));
    ctx.fillStyle = def.accent;
    ctx.fillRect(x - r * 0.3, y - r * 0.5, r * 0.2, r);
    ctx.fillRect(x + r * 0.15, y - r * 0.3, r * 0.2, r * 0.7);
  } else {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.bezierCurveTo(x + r * 1.1, y + r * 0.1, x + r * 0.6, y + r, x, y + r);
    ctx.bezierCurveTo(x - r * 0.6, y + r, x - r * 1.1, y + r * 0.1, x, y - r);
    ctx.closePath();
    ink(ctx, def.color, Math.max(1.6, r * 0.16));
    ellipsePath(ctx, x - r * 0.22, y + r * 0.2, r * 0.18, r * 0.3, 0.4);
    ctx.fillStyle = def.accent;
    ctx.fill();
  }
}

export const create: MiniFactory = (env) => new WoodcutGame(env);
