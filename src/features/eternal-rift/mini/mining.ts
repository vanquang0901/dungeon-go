/**
 * Mỏ Tinh Thạch (Group A): chọn một trong ba mạch quặng rồi bổ cuốc theo kim
 * chạy trên cung nhịp. Cả lượt có 30 nhát cuốc, không tính giờ.
 *
 * Mỗi mạch có ba lớp (đá → quặng → lõi), lớp trong cứng hơn và quý hơn. Bổ khi
 * kim ở vùng vàng = Tốt (2 sát thương), đúng vạch trắng = Hoàn Hảo (3). Trượt
 * mất chuỗi và mòn thêm một nhát. Chuỗi nhát chuẩn tăng tỉ lệ Bổ Chí Mạng (rơi
 * gấp đôi, +1 sát thương). Độ hiếm đến từ loại mạch + kỹ năng, không từ dụng cụ.
 */

import { clamp, clamp01, ease, lerp, TAU } from "../core/math";
import { MAT_BY_ID, type MatBag, type MatId } from "../meta/materials";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, mix, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, cardButton, darkPanel, drawHero, drawRockShape, hash, hints, hudTop, inRect, type Judge, judgePop, K, label,
  meter, MiniFx, paintGround, paintMotes, paintSky, paintVignette, pulse, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

export type VeinKind = "copper" | "iron" | "silver" | "gold" | "crystal";

interface VeinDef {
  id: VeinKind;
  name: string;
  ore: MatId;
  color: string;
  accent: string;
  /** 0 phổ biến, 1 ít gặp, 2 hiếm. */
  rarity: number;
  /** Hệ số tốc độ kim và bề rộng vùng vàng so với mạch đồng. */
  speed: number;
  zone: number;
  /** Độ bền ba lớp: đá, quặng, lõi. */
  hp: [number, number, number];
  scoreMult: number;
  /** Trọng số xuất hiện theo độ khó. */
  weight: [number, number, number];
  hint: string;
  /** Sản lượng quặng của lớp quặng và lõi (lõi gấp đôi), than của hai lớp đó. */
  oreYield: [number, number];
  coal: [number, number];
}

export const VEINS: Record<VeinKind, VeinDef> = {
  copper: {
    id: "copper", name: "Mạch Đồng", ore: "copper_ore", color: "#d98a55", accent: "#ffc79a", rarity: 0, speed: 1, zone: 1,
    hp: [4, 6, 8], scoreMult: 1, weight: [40, 34, 28], hint: "Kim chậm, vùng rộng", oreYield: [1.2, 2.4], coal: [1.4, 0.2],
  },
  iron: {
    id: "iron", name: "Mạch Sắt", ore: "iron_ore", color: "#9aa3b5", accent: "#dfe6f0", rarity: 0, speed: 1.05, zone: 0.96,
    hp: [4, 6, 9], scoreMult: 1.05, weight: [40, 34, 28], hint: "Đá cứng hơn một chút", oreYield: [1.2, 2.4], coal: [1.4, 0.2],
  },
  silver: {
    id: "silver", name: "Mạch Bạc", ore: "silver_ore", color: "#cfd8e6", accent: "#ffffff", rarity: 1, speed: 1.16, zone: 0.86,
    hp: [5, 7, 9], scoreMult: 1.4, weight: [13, 17, 21], hint: "Kim khá nhanh", oreYield: [0.9, 1.8], coal: [1.5, 0],
  },
  gold: {
    id: "gold", name: "Mạch Vàng", ore: "gold_ore", color: "#f2c14e", accent: "#fff3b0", rarity: 2, speed: 1.28, zone: 0.76,
    hp: [5, 8, 10], scoreMult: 1.8, weight: [3, 7, 11], hint: "Kim nhanh, vùng hẹp", oreYield: [0.7, 1.4], coal: [1.5, 0],
  },
  crystal: {
    id: "crystal", name: "Mạch Pha Lê", ore: "magic_crystal", color: "#b48cff", accent: "#f0e4ff", rarity: 2, speed: 1.35, zone: 0.7,
    hp: [5, 8, 11], scoreMult: 2, weight: [3, 6, 10], hint: "Kim rất nhanh, vùng rất hẹp", oreYield: [0.5, 1], coal: [1.5, 0],
  },
};
const VEIN_LIST = Object.values(VEINS);
const RARITY_NAME = ["Phổ biến", "Ít gặp", "Hiếm"];
const RARITY_STARS = ["Độ khó ★☆☆", "Độ khó ★★☆", "Độ khó ★★★"];
const LAYER_NAME = ["Lớp đá", "Lớp quặng", "Lõi"];
/** Nới nền ra ngoài khung nhìn để lúc rung màn hình không hở mép. */
const SHAKE_PAD = 32;
const padView = (v: MiniView, p: number): MiniView => ({ ...v, left: v.left - p, top: v.top - p, right: v.right + p, bottom: v.bottom + p });
const LAYER_SPEED = [1, 1.06, 1.12];
const LAYER_ZONE = [1, 0.95, 0.9];
const LAYER_BONUS = [40, 70, 120];
const STONE_YIELD = 1.5;

/** Tốc độ kim (cung/giây), nửa bề rộng vùng vàng, nửa bề rộng vạch trắng, độ dao động tốc độ, hệ số sản lượng, hệ số điểm. */
const TIERS = [
  { speed: 0.7, zone: 0.115, perf: 0.034, jitter: 0.04, yield: 1, score: 1 },
  { speed: 0.88, zone: 0.1, perf: 0.03, jitter: 0.1, yield: 1.15, score: 1.4 },
  { speed: 1.05, zone: 0.088, perf: 0.027, jitter: 0.18, yield: 1.3, score: 2 },
];

export const SWINGS = 30;
/** Trần cứng mỗi lượt để kinh tế không vỡ dù bot hoàn hảo gặp may. */
export const MINING_CAPS: Record<string, number> = {
  stone: 18, coal: 18, copper_ore: 28, iron_ore: 28, silver_ore: 6, gold_ore: 4, magic_crystal: 3, diamond_shard: 2,
};
const LOOT_ORDER: MatId[] = ["stone", "coal", "copper_ore", "iron_ore", "silver_ore", "gold_ore", "magic_crystal", "diamond_shard"];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

const IDLE_WARN = 20;
const IDLE_MAX = 30;
const GROUND_Y = 556;
const HERO_X = 516;
const HERO_Y = 606;
const VEIN_L = 652;
const VEIN_Y = 606;
const LAYER_W = [150, 128, 104];
const LAYER_H = [250, 214, 176];
const AX = 804;
const AY = 500;
const AR = 236;
const A0 = Math.PI + 0.52;
const A1 = TAU - 0.52;
const CARD_W = 250;
const CARD_H = 184;
const CARD_GAP = 30;
const CARD_Y = 262;
const cardX = (i: number) => (STAGE_W - (CARD_W * 3 + CARD_GAP * 2)) / 2 + i * (CARD_W + CARD_GAP);
const arcAngle = (p: number) => lerp(A0, A1, p);

type Phase = "pick" | "mine" | "break" | "end";

interface Flyer {
  mat: MatId;
  sx: number;
  sy: number;
  t: number;
  dur: number;
  seed: number;
}

export class MiningGame implements MiniGame {
  done = false;
  score = 0;
  swings = SWINGS;
  streak = 0;
  bestStreak = 0;
  hits = 0;
  perfects = 0;
  misses = 0;
  crits = 0;
  veinsBroken = 0;
  brokenKinds: VeinKind[] = [];
  loot: MatBag = {};
  phase: Phase = "pick";
  cards: VeinKind[] = [];
  vein: VeinKind | null = null;
  layer = 0;
  layerHp = 0;
  layerMax = 1;
  /** Vị trí kim 0..1 trên cung, hướng chạy ±1, tốc độ (cung/giây). */
  needle = 0;
  dir = 1;
  speed = 1;
  /** Tâm vùng vàng, nửa bề rộng vùng vàng và vạch trắng. */
  zoneC = 0.5;
  zoneW = 0.1;
  perfW = 0.03;
  /** Số giây từ lúc điểm yếu đổi chỗ (bot dùng để mô phỏng phản xạ). */
  zoneAge = 0;
  idleT = 0;
  private lock = 0;
  private pickT = 0;
  private breakT = 0;
  private endT = 0;
  private t = 0;
  private acc: Partial<Record<MatId, number>> = {};
  private fx = new MiniFx();
  private swing = new Swing(0.26);
  private hitT = 0;
  private bannerT = 9;
  private bannerText = "";
  private bannerColor: string = K.goldLight;
  private mark = { p: 0.5, t: 9, j: "good" as Judge };
  private flyers: Flyer[] = [];
  private rowBump: Partial<Record<MatId, number>> = {};
  private veinSeed = 1;
  private lastVein: VeinKind | null = null;
  private cfg: (typeof TIERS)[number];
  private tier: number;
  private lastInp: MiniInput | null = null;

  constructor(private env: MiniEnv) {
    this.tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[this.tier];
    this.dealCards();
  }

  /* -------------------------------- logic -------------------------------- */

  get canStrike() {
    return this.phase === "mine" && this.lock <= 0;
  }

  /** Tỉ lệ Bổ Chí Mạng của nhát kế tiếp nếu trúng (chưa tính thưởng Hoàn Hảo). */
  get critChance() {
    return clamp(0.03 + 0.025 * this.streak, 0, 0.4);
  }

  /** Số giây tới lần kế tiếp kim đi qua tâm vùng vàng (cho bot kiểm thử). */
  timeToZone() {
    const p = this.needle;
    const c = this.zoneC;
    if ((c - p) * this.dir >= 0) return Math.abs(c - p) / this.speed;
    return (this.dir > 0 ? 1 - p + (1 - c) : p + c) / this.speed;
  }

  update(dt: number, inp: MiniInput) {
    this.lastInp = inp;
    this.t += dt;
    this.fx.update(dt);
    this.swing.update(dt);
    this.bannerT += dt;
    this.mark.t += dt;
    this.hitT = Math.max(0, this.hitT - dt * 5);
    this.lock = Math.max(0, this.lock - dt);
    for (const k of LOOT_ORDER) if (this.rowBump[k]) this.rowBump[k] = Math.max(0, (this.rowBump[k] ?? 0) - dt * 4);
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      if (f.t >= f.dur) {
        this.flyers.splice(i, 1);
        this.rowBump[f.mat] = 1;
        this.env.sfx("pickup", 0.35);
      }
    }
    if (this.done) return;

    if (this.phase === "end") {
      this.endT -= dt;
      if (this.endT <= 0) this.done = true;
      return;
    }
    if (this.phase === "break") {
      this.breakT += dt;
      if (this.breakT >= 1.05) {
        if (this.swings <= 0) this.finish("CUỐC ĐÃ MÒN!");
        else {
          this.dealCards();
          this.phase = "pick";
          this.pickT = 0;
        }
      }
      return;
    }

    // đứng yên quá lâu thì mỏ đóng cửa: lượt chơi không bao giờ treo
    this.idleT += dt;
    if (this.idleT >= IDLE_MAX) {
      this.finish("MỎ ĐÓNG CỬA!");
      return;
    }

    if (this.phase === "pick") {
      this.pickT += dt;
      let choice = -1;
      if (inp.num >= 1 && inp.num <= 3) choice = inp.num - 1;
      if (inp.downP) for (let i = 0; i < 3; i++) if (inRect(inp.mx, inp.my, cardX(i), CARD_Y, CARD_W, CARD_H)) choice = i;
      if (choice >= 0 && this.pickT > 0.2) this.choose(choice);
      return;
    }

    // pha bổ cuốc: chấm theo vị trí kim người chơi vừa nhìn thấy, rồi mới cho kim chạy tiếp
    this.zoneAge += dt;
    if ((inp.actionP || inp.downP) && this.lock <= 0) this.strike();
    if (this.phase !== "mine") return;
    this.needle += this.dir * this.speed * dt;
    if (this.needle > 1) {
      this.needle = 2 - this.needle;
      this.dir = -1;
      this.env.sfx("tick", 0.16);
    } else if (this.needle < 0) {
      this.needle = -this.needle;
      this.dir = 1;
      this.env.sfx("tick", 0.16);
    }
  }

  /** Chia ba thẻ mạch: luôn có ít nhất một mạch phổ biến, không bao giờ ba thẻ giống nhau. */
  private dealCards() {
    const rng = this.env.rng;
    const w = (v: VeinDef) => v.weight[this.tier];
    const cards: VeinKind[] = [rng.chance(0.5) ? "copper" : "iron", rng.weighted(VEIN_LIST, w).id, rng.weighted(VEIN_LIST, w).id];
    if (cards[1] === cards[0] && cards[2] === cards[0]) cards[2] = cards[0] === "copper" ? "iron" : "copper";
    this.cards = rng.shuffle(cards);
  }

  /** Chọn thẻ mạch thứ `i` (0..2). */
  choose(i: number) {
    if (this.phase !== "pick" || i < 0 || i >= this.cards.length) return;
    this.vein = this.cards[i];
    this.lastVein = this.vein;
    this.veinSeed = 1 + Math.floor(this.env.rng.next() * 900);
    this.layer = 0;
    this.phase = "mine";
    this.idleT = 0;
    this.needle = 0;
    this.dir = 1;
    this.lock = 0.2;
    this.setLayer();
    this.env.sfx("ui", 0.7);
    this.env.sfx("spawn", 0.5);
    this.fx.burst(VEIN_L + LAYER_W[0], VEIN_Y - 20, { n: 10, kind: "smoke", color: "#c9b8a8", speed: 200, gravity: -30, r: 12, life: 0.6 });
  }

  private setLayer() {
    const def = VEINS[this.vein as VeinKind];
    this.layerMax = def.hp[this.layer];
    this.layerHp = this.layerMax;
    this.moveZone();
  }

  /** Điểm yếu đổi chỗ sau mỗi nhát; tốc độ kim dao động nhẹ theo độ khó. */
  private moveZone() {
    const def = VEINS[this.vein as VeinKind];
    const rng = this.env.rng;
    const zk = def.zone * LAYER_ZONE[this.layer];
    this.zoneW = this.cfg.zone * zk;
    this.perfW = this.cfg.perf * Math.sqrt(zk);
    const lo = this.zoneW + 0.03;
    let c = rng.range(lo, 1 - lo);
    for (let k = 0; k < 6 && Math.abs(c - this.zoneC) < 0.2; k++) c = rng.range(lo, 1 - lo);
    this.zoneC = c;
    this.speed = this.cfg.speed * def.speed * LAYER_SPEED[this.layer] * rng.range(1 - this.cfg.jitter, 1 + this.cfg.jitter);
    this.zoneAge = 0;
  }

  /** Bổ một nhát cuốc tại vị trí kim hiện tại. */
  strike() {
    if (this.phase !== "mine" || this.lock > 0 || !this.vein) return;
    const def = VEINS[this.vein];
    const fx = this.fx;
    this.idleT = 0;
    this.lock = 0.24;
    this.swing.start();
    this.swing.t = 0.22;
    this.swings -= 1;
    const d = Math.abs(this.needle - this.zoneC);
    const judge: Judge = d <= this.perfW ? "perfect" : d <= this.zoneW ? "good" : "miss";
    const a = arcAngle(this.needle);
    const jx = AX + Math.cos(a) * (AR + 50);
    const jy = AY + Math.sin(a) * (AR + 50);
    this.mark = { p: this.needle, t: 0, j: judge };
    const w = LAYER_W[this.layer];
    const h = LAYER_H[this.layer];
    const ix = VEIN_L + w * 0.16;
    const iy = VEIN_Y - h * 0.52;
    judgePop(fx, jx, jy, judge);

    if (judge === "miss") {
      // trượt: mất chuỗi và mòn cuốc thêm một nhát
      this.misses += 1;
      this.streak = 0;
      this.swings -= 1;
      this.env.sfx("thud", 0.6);
      this.env.sfx("block", 0.35);
      fx.text(STAGE_W / 2, 118, "−1 nhát", K.red, 24, 0.9);
      fx.burst(ix, iy, { n: 7, kind: "smoke", color: "#b8a898", speed: 140, gravity: -30, r: 10, life: 0.5 });
      fx.shake(4, 0.14);
    } else {
      const perfect = judge === "perfect";
      const crit = this.env.rng.chance(this.critChance + (perfect ? 0.08 : 0));
      this.streak += 1;
      this.hits += 1;
      if (perfect) this.perfects += 1;
      if (crit) this.crits += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.hitT = 1;
      const dealt = Math.min((perfect ? 3 : 2) + (crit ? 1 : 0), this.layerHp);
      this.layerHp -= dealt;
      const mult = 1 + Math.min(this.streak, 12) * 0.08;
      const pts = this.addScore((perfect ? 50 : 20) * mult * def.scoreMult + (crit ? 30 : 0));
      fx.text(ix - 30, iy - 70, `+${pts}`, perfect ? K.goldLight : K.cream, perfect ? 30 : 24);
      // sản lượng chia đều theo độ bền của lớp, chí mạng nhân đôi phần của nhát này
      const share = (dealt / this.layerMax) * (crit ? 2 : 1) * this.cfg.yield;
      for (const [mat, amount] of this.layerYield(def)) this.gain(mat, amount * share, ix, iy);
      // phản hồi
      const rock = this.layer === 0 ? "#b8b2a8" : this.layer === 1 ? mix("#8f8790", def.color, 0.4) : def.color;
      fx.burst(ix, iy, { n: perfect ? 14 : 9, kind: "chip", color: [rock, darken(rock, 0.25), def.accent], speed: perfect ? 420 : 320, angle: Math.PI * 1.25, spread: 1.9, gravity: 900, r: 8, life: 0.7 });
      fx.burst(ix, iy, { n: perfect ? 8 : 4, kind: "spark", color: ["#fff3b0", "#ffffff"], speed: 300, gravity: 300, r: 8, life: 0.4 });
      fx.shake(crit ? 11 : perfect ? 7 : 4, crit ? 0.26 : 0.16);
      this.env.sfx(perfect ? "hitHeavy" : "hit", 0.7);
      this.env.sfx("clink", perfect ? 0.6 : 0.4);
      this.env.note(SCALE[Math.min(SCALE.length - 1, Math.floor(this.streak / 2))] - 5, 0.13, perfect ? 0.12 : 0.07);
      if (crit) {
        fx.text(ix + 40, iy - 130, "BỔ CHÍ MẠNG! ×2", "#ffb347", 32, 1.1);
        fx.ring(ix, iy, "#ffd98a", 20, 170, 0.4, 7);
        fx.flash("#ffe9b0", 0.2);
        this.env.sfx("crit", 0.8);
      }
      if (this.layerHp <= 0) this.breakLayer(def, perfect, ix, iy);
    }

    if (this.phase === "mine") {
      if (this.swings <= 0) {
        this.swings = 0;
        this.finish("CUỐC ĐÃ MÒN!");
      } else this.moveZone();
    } else if (this.swings < 0) this.swings = 0;
  }

  private layerYield(def: VeinDef): [MatId, number][] {
    if (this.layer === 0) return [["stone", STONE_YIELD]];
    const i = this.layer - 1;
    return [[def.ore, def.oreYield[i]], ["coal", def.coal[i]]];
  }

  private breakLayer(def: VeinDef, perfect: boolean, ix: number, iy: number) {
    const fx = this.fx;
    const cx = VEIN_L + LAYER_W[this.layer];
    const cy = VEIN_Y - LAYER_H[this.layer] * 0.5;
    const bonus = this.addScore(LAYER_BONUS[this.layer] * def.scoreMult);
    const rock = this.layer === 0 ? "#b8b2a8" : this.layer === 1 ? mix("#8f8790", def.color, 0.4) : def.color;
    fx.burst(cx, cy, { n: 26, kind: "chip", color: [rock, darken(rock, 0.3), lighten(rock, 0.3)], speed: 520, gravity: 1000, r: 11, life: 0.9 });
    fx.burst(cx, cy, { n: 10, kind: "smoke", color: "#d9cbbd", speed: 240, gravity: -40, r: 16, life: 0.7 });
    fx.ring(cx, cy, "#ffffff", 40, 230, 0.4, 8);
    fx.text(cx, cy - 40, `VỠ ${LAYER_NAME[this.layer].toUpperCase()}! +${bonus}`, K.cream, 28, 1.1);
    fx.shake(10, 0.28);
    this.env.sfx("explode", 0.45);
    this.env.sfx("thud", 0.7);
    if (this.layer < 2) {
      this.layer += 1;
      this.setLayer();
      this.lock = 0.34;
      return;
    }
    // vỡ lõi: phá xong cả mạch
    this.veinsBroken += 1;
    this.brokenKinds.push(def.id);
    this.addScore(200 * def.scoreMult);
    if (def.rarity === 2 && this.env.rng.chance(0.1 + 0.015 * Math.min(this.streak, 8) + (perfect ? 0.03 : 0))) {
      if (this.give("diamond_shard", 1, ix, iy) > 0) {
        fx.text(cx, cy - 150, "MẢNH KIM CƯƠNG!", "#9fe8ff", 34, 1.5);
        fx.burst(cx, cy, { n: 20, kind: "star", color: ["#9fe8ff", "#ffffff"], speed: 420, gravity: 260, r: 10, life: 1.1 });
        this.env.sfx("upgrade", 0.8);
      }
    }
    fx.burst(cx, cy, { n: 22, kind: "spark", color: [def.color, def.accent, "#ffffff"], speed: 460, gravity: 240, r: 11, life: 1 });
    fx.flash(def.accent, 0.32);
    fx.shake(15, 0.45);
    this.bannerText = "PHÁ MẠCH!";
    this.bannerColor = def.rarity > 0 ? def.accent : K.goldLight;
    this.bannerT = 0;
    this.env.sfx("waveClear", 0.7);
    this.vein = null;
    this.phase = "break";
    this.breakT = 0;
  }

  /** Cộng điểm đã nhân hệ số độ khó; trả về số điểm thực cộng. */
  private addScore(base: number) {
    const pts = Math.round(base * this.cfg.score);
    this.score += pts;
    return pts;
  }

  /** Cộng dồn phần lẻ; đủ một đơn vị thì rơi ra thật. */
  private gain(mat: MatId, amount: number, x: number, y: number) {
    if (amount <= 0) return;
    const v = (this.acc[mat] ?? 0) + amount;
    const n = Math.floor(v + 1e-9);
    this.acc[mat] = v - n;
    if (n > 0) this.give(mat, n, x, y);
  }

  private give(mat: MatId, n: number, x: number, y: number) {
    const have = this.loot[mat] ?? 0;
    const add = Math.min(n, (MINING_CAPS[mat] ?? 99) - have);
    if (add <= 0) return 0;
    this.loot[mat] = have + add;
    const def = MAT_BY_ID[mat];
    this.fx.text(x + 70 + (this.flyers.length % 3) * 26, y + 10 - (this.flyers.length % 4) * 24, `+${add} ${def.name}`, lighten(def.color, 0.35), 20, 1);
    for (let i = 0; i < Math.min(add, 3); i++) {
      if (this.flyers.length > 24) this.flyers.shift();
      this.flyers.push({ mat, sx: x + i * 16, sy: y - i * 10, t: -i * 0.07, dur: 0.62, seed: this.flyers.length + i * 7 });
    }
    return add;
  }

  private finish(text: string) {
    if (this.phase === "end") return;
    this.phase = "end";
    this.endT = 1.4;
    this.bannerText = text;
    this.bannerColor = this.veinsBroken >= 2 ? K.goldLight : K.cream;
    this.bannerT = 0;
    this.env.sfx(this.veinsBroken >= 2 ? "fanfare" : "waveClear", 0.7);
  }

  finishEarly() {
    if (this.done) return;
    this.phase = "end";
    this.done = true;
  }

  outcome(): MiniOutcome {
    const g = (m: MatId) => this.loot[m] ?? 0;
    const ore = g("copper_ore") + g("iron_ore") + g("silver_ore") + g("gold_ore");
    const total = this.hits + this.misses;
    return {
      score: Math.round(this.score),
      success: this.veinsBroken >= 2,
      stats: [
        { label: "Mạch đã phá", value: String(this.veinsBroken) },
        { label: "Nhát Hoàn Hảo", value: total ? `${this.perfects}/${total}` : "—" },
        { label: "Chuỗi dài nhất", value: String(this.bestStreak) },
        { label: "Bổ Chí Mạng", value: String(this.crits) },
        { label: "Quặng thu được", value: String(ore) },
      ],
      loot: { ...this.loot },
      events: [{ type: "ore", n: ore }],
      detail: {
        veins: this.veinsBroken, veinKinds: [...this.brokenKinds], perfects: this.perfects, crits: this.crits,
        misses: this.misses, bestStreak: this.bestStreak, swingsLeft: Math.max(0, this.swings),
      },
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintCave(ctx, padView(view, SHAKE_PAD), time);
    this.drawCart(ctx, 1096, 668);
    this.drawVein(ctx, time);

    const won = this.phase === "end" && this.veinsBroken >= 2;
    drawHero(ctx, this.env, HERO_X, HERO_Y, {
      scale: 2.6, angle: won ? Math.PI / 2 : 0.16, time, tool: "pickaxe",
      anim: won ? "victory" : this.swing.active ? "chop" : "idle", u: won ? clamp01(1 - this.endT / 1.4) : this.swing.u,
      face: this.streak >= 6 ? "happy" : undefined,
    });

    if (this.phase === "mine") this.drawGauge(ctx, time);
    this.drawFlyers(ctx);
    fx.draw(ctx);
    ctx.restore();

    paintVignette(ctx, view, 0.46);

    // HUD
    hudTop(ctx, view, time, { score: this.score, combo: this.streak, right: `Chí mạng ${Math.round(this.critChance * 100)}%` });
    this.drawSwings(ctx, time);
    this.drawLoot(ctx);
    if (this.phase === "pick") this.drawCards(ctx, view);
    if (this.idleT > IDLE_WARN && this.phase !== "end") {
      label(ctx, `Mỏ sắp đóng cửa: ${Math.ceil(IDLE_MAX - this.idleT)}`, STAGE_W / 2, 176, { size: 24, color: K.red });
    }
    if (this.t < 9 && this.phase !== "end") {
      ctx.globalAlpha = clamp01((9 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 30, [["Chuột / 1 2 3", "Chọn mạch"], ["Space / Chuột", "Bổ cuốc"]]);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / 1.3, {
      color: this.bannerColor,
      sub: this.phase === "end" ? `Phá được ${this.veinsBroken} mạch` : undefined,
    });
    fx.drawFlash(ctx, view);
  }

  private paintCave(ctx: Ctx, view: MiniView, time: number) {
    const vw = view.right - view.left;
    paintSky(ctx, view, [[0, "#2c2036"], [0.5, "#4b3447"], [1, "#6c4849"]], view.top, GROUND_Y);
    // vách hang phía xa: các ụ đá lượn sóng
    ctx.fillStyle = "#3d2b40";
    ctx.beginPath();
    ctx.moveTo(view.left - 10, GROUND_Y + 4);
    for (let x = view.left - 10; x <= view.right + 30; x += 30) {
      ctx.lineTo(x, 392 - Math.sin(x * 0.006 + 1.3) * 46 - Math.sin(x * 0.019) * 22);
    }
    ctx.lineTo(view.right + 30, GROUND_Y + 4);
    ctx.closePath();
    ctx.fill();
    // cửa hầm bên trái có ánh đèn ấm hắt ra
    ctx.beginPath();
    ctx.moveTo(96, GROUND_Y + 2);
    ctx.lineTo(96, 380);
    ctx.quadraticCurveTo(205, 270, 314, 380);
    ctx.lineTo(314, GROUND_Y + 2);
    ctx.closePath();
    ink(ctx, "#241826", 4);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, 205, 470, 150, "#ffb46a", 0.42 + 0.06 * Math.sin(time * 2.1));
    ctx.restore();
    // pha lê lấp lánh trên vách
    const clusters: [number, number, number, string][] = [
      [430, 420, 0.9, "#9b7be0"], [1018, 384, 1.1, "#6fd0e8"], [1196, 470, 0.9, "#b48cff"], [36, 356, 1, "#6fd0e8"], [610, 352, 0.6, "#b48cff"],
      [860, 330, 0.55, "#8fe0c8"],
    ];
    clusters.forEach(([x, y, s, c], i) => drawCluster(ctx, x, y, s, c, time, i * 13 + 2));
    // khung gỗ chống hầm
    for (const x of [80, 330]) {
      roundRectPath(ctx, x - 13, 300, 26, GROUND_Y - 290, 6);
      ink(ctx, "#8a5a3c", 3.4);
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(x - 8, 306, 5, GROUND_Y - 304);
    }
    roundRectPath(ctx, 46, 284, 318, 30, 8);
    ink(ctx, "#a06a44", 3.4);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(54, 290, 302, 5);
    // trần hang + thạch nhũ (kéo kín lên mép trên của view)
    ctx.fillStyle = "#241826";
    ctx.fillRect(view.left, view.top - 2, vw, 40 - view.top);
    const i0 = Math.floor(view.left / 74) - 1;
    const i1 = Math.ceil(view.right / 74) + 1;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = i0; i <= i1; i++) {
        const far = pass === 0;
        const x = i * 74 + (hash(i * 1.7 + pass * 9) - 0.5) * 50 + (far ? 37 : 0);
        const len = (far ? 50 : 34) + hash(i * 3.1 + pass * 5) * (far ? 150 : 96);
        const w = 34 + hash(i * 5.3 + pass) * 34;
        ctx.beginPath();
        ctx.moveTo(x - w / 2, 30);
        ctx.quadraticCurveTo(x - w * 0.14, 30 + len * 0.55, x, 30 + len);
        ctx.quadraticCurveTo(x + w * 0.14, 30 + len * 0.55, x + w / 2, 30);
        ctx.closePath();
        ink(ctx, far ? "#3a293e" : "#241826", far ? 0 : 3, far ? null : "#1a1020");
      }
    }
    // đèn lồng treo: một trên xà gỗ, một trên trần
    drawLantern(ctx, 205, 314, 46, time, 0);
    drawLantern(ctx, 1008, 30, 150, time, 1.7);
    // nền hang
    paintGround(ctx, view, GROUND_Y, "#8d6853", "#4f3438", "#a98065");
    ctx.fillStyle = "rgba(60,36,40,0.22)";
    for (let i = 0; i < 34; i++) {
      const x = view.left + hash(i * 2.9 + 4) * vw;
      const y = GROUND_Y + 14 + hash(i * 6.1) * 140;
      ellipsePath(ctx, x, y, 8 + hash(i) * 16, 3 + hash(i + 3) * 4);
      ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = view.left + hash(i * 4.7 + 11) * vw;
      drawRockShape(ctx, x, GROUND_Y + 22 + hash(i * 2.2) * 30, 9 + hash(i) * 9, 12 + hash(i + 5) * 8, "#9a8478", i);
    }
    // đường ray
    for (let x = Math.floor(view.left / 58) * 58; x <= view.right + 58; x += 58) {
      roundRectPath(ctx, x - 9, 660, 18, 26, 4);
      ink(ctx, "#7a4f38", 2.6);
    }
    for (const y of [664, 680]) {
      ctx.beginPath();
      ctx.moveTo(view.left - 10, y);
      ctx.lineTo(view.right + 10, y);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = y === 664 ? "#8088a0" : "#aab2c6";
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    paintMotes(ctx, view, time, 16, "#ffd9a0", 7);
  }

  /** Xe goòng chứa quặng: đầy dần theo số nguyên liệu đã thu. */
  private drawCart(ctx: Ctx, x: number, y: number) {
    let total = 0;
    const owned: MatId[] = [];
    for (const m of LOOT_ORDER) {
      const n = this.loot[m] ?? 0;
      total += n;
      if (n > 0) owned.push(m);
    }
    ctx.fillStyle = "rgba(30,16,30,0.3)";
    ellipsePath(ctx, x, y + 14, 92, 12);
    ctx.fill();
    // đống quặng nhô lên khỏi thành xe
    const heap = Math.min(11, Math.ceil(total / 3));
    for (let i = 0; i < heap; i++) {
      const row = i < 5 ? 0 : i < 9 ? 1 : 2;
      const col = row === 0 ? i : row === 1 ? i - 5 : i - 9;
      const n = row === 0 ? 5 : row === 1 ? 4 : 2;
      const px = x + (col - (n - 1) / 2) * 25;
      const py = y - 96 - row * 17;
      drawMat(ctx, owned[i % Math.max(1, owned.length)] ?? "stone", px, py, 15, i * 3 + 1);
    }
    ctx.beginPath();
    ctx.moveTo(x - 78, y - 96);
    ctx.lineTo(x + 78, y - 96);
    ctx.lineTo(x + 60, y - 22);
    ctx.lineTo(x - 60, y - 22);
    ctx.closePath();
    ink(ctx, "#a8703f", 3.6);
    ctx.fillStyle = "rgba(60,30,30,0.2)";
    ctx.beginPath();
    ctx.moveTo(x - 66, y - 48);
    ctx.lineTo(x + 66, y - 48);
    ctx.lineTo(x + 60, y - 22);
    ctx.lineTo(x - 60, y - 22);
    ctx.closePath();
    ctx.fill();
    roundRectPath(ctx, x - 84, y - 104, 168, 14, 6);
    ink(ctx, "#8088a0", 3);
    for (const dx of [-40, 0, 40]) {
      ctx.beginPath();
      ctx.moveTo(x + dx * 1.08, y - 90);
      ctx.lineTo(x + dx * 0.86, y - 24);
      ctx.strokeStyle = alpha(OUTLINE, 0.5);
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    for (const dx of [-38, 38]) {
      ctx.beginPath();
      ctx.arc(x + dx, y - 12, 16, 0, TAU);
      ink(ctx, "#6b7086", 3.2);
      ctx.beginPath();
      ctx.arc(x + dx, y - 12, 5.5, 0, TAU);
      ink(ctx, "#c9cedb", 2);
    }
  }

  private drawVein(ctx: Ctx, time: number) {
    // vụn đá còn lại của mạch vừa phá
    if (!this.vein) {
      if (!this.lastVein) return;
      const def = VEINS[this.lastVein];
      for (let i = 0; i < 7; i++) {
        const x = VEIN_L + 30 + hash(this.veinSeed + i * 2.3) * 240;
        const s = 12 + hash(this.veinSeed + i * 4.1) * 16;
        drawRockShape(ctx, x, VEIN_Y + 4 + hash(i) * 10, s, s * 1.1, i % 3 === 0 ? def.color : "#a89f98", this.veinSeed + i);
      }
      return;
    }
    const def = VEINS[this.vein];
    const L = this.layer;
    const w = LAYER_W[L];
    const h = LAYER_H[L];
    const kick = Math.sin(this.hitT * 28) * this.hitT * 7;
    const cx = VEIN_L + w + kick;
    const cyMid = VEIN_Y - h * 0.5;
    const seed = this.veinSeed + L * 31;
    ctx.fillStyle = "rgba(30,16,30,0.3)";
    ellipsePath(ctx, cx, VEIN_Y + 4, w * 1.1, 16);
    ctx.fill();
    // đá vụn quanh chân mạch
    for (let i = 0; i < 4 + L * 2; i++) {
      const x = VEIN_L - 20 + hash(seed + i * 2.7) * (w * 2 + 60);
      drawRockShape(ctx, x, VEIN_Y + 8 + hash(i + seed) * 8, 9 + hash(i * 3 + seed) * 9, 12, "#a89f98", seed + i);
    }
    if (L === 2) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, cx, cyMid, w * 2.1, def.color, 0.34 + 0.1 * Math.sin(time * 3.2));
      ctx.restore();
    }
    const body = L === 0 ? "#aaa29b" : L === 1 ? mix("#8f8790", def.color, 0.34) : mix(def.color, "#ffffff", 0.12);
    drawRockShape(ctx, cx, VEIN_Y, w, h, body, seed);
    // quặng lộ ra: vài đốm ở lớp đá, dày đặc ở lớp quặng, lõi là khối tinh thể
    const nug = L === 0 ? 4 : L === 1 ? 11 : 8;
    for (let i = 0; i < nug; i++) {
      const a = hash(seed + i * 1.9) * TAU;
      const rr = Math.sqrt(hash(seed + i * 3.7)) * 0.68;
      const x = cx + Math.cos(a) * rr * w * 0.86;
      const y = cyMid + Math.sin(a) * rr * h * 0.42;
      const r = (L === 0 ? 9 : L === 1 ? 13 : 17) * (0.75 + hash(seed + i * 6.1) * 0.5);
      if (def.id === "crystal" && L > 0) drawShard(ctx, x, y, r, def.color, def.accent, (hash(seed + i) - 0.5) * 1.4);
      else drawNugget(ctx, x, y, r, L === 2 ? lighten(def.color, 0.18) : def.color, def.accent, seed + i * 5);
      if (L > 0 && Math.sin(time * 3 + i * 1.7) > 0.72) sparkle(ctx, x + r * 0.4, y - r * 0.5, 7, "#ffffff", time);
    }
    // vết nứt toả ra từ chỗ cuốc bổ
    const frac = 1 - this.layerHp / this.layerMax;
    const ix = VEIN_L + w * 0.2 + kick;
    const iy = VEIN_Y - h * 0.52;
    const shown = frac * 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < 7; i++) {
      const k = clamp01(shown - i);
      if (k <= 0) break;
      const a0 = lerp(-1.2, 1.2, (i * 0.618 + hash(seed + i)) % 1);
      const len = (0.55 + hash(seed + i * 3.7) * 0.45) * w * 1.15 * k;
      let x = ix;
      let y = iy;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 1; s <= 3; s++) {
        const aa = a0 + (hash(seed + i * 5.1 + s) - 0.5) * 0.9;
        x += (Math.cos(aa) * len) / 3;
        y += (Math.sin(aa) * len) / 3 * 0.8;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 5.5 - i * 0.3;
      ctx.stroke();
      ctx.strokeStyle = "rgba(20,10,16,0.75)";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    // điểm yếu trên mặt đá ứng với vùng vàng
    if (this.phase === "mine") {
      const a = arcAngle(this.zoneC);
      const sx = cx + Math.cos(a) * w * 0.62;
      const sy = cyMid + Math.sin(a) * h * 0.36;
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(time * 7);
      sparkle(ctx, sx, sy, 15, "#fff3b0", time * 1.5);
      ctx.globalAlpha = 1;
    }
  }

  /** Cung nhịp: nền tối, vùng vàng, vạch trắng, kim chạy. */
  private drawGauge(ctx: Ctx, time: number) {
    const def = this.vein ? VEINS[this.vein] : null;
    if (!def) return;
    const grow = ease.outBack(clamp01(this.zoneAge / 0.16));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(AX, AY, AR, A0, A1);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 36;
    ctx.stroke();
    ctx.strokeStyle = "#5a3a44";
    ctx.lineWidth = 27;
    ctx.stroke();
    // vạch chia mờ
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    for (let i = 1; i < 10; i++) {
      const a = arcAngle(i / 10);
      ctx.beginPath();
      ctx.moveTo(AX + Math.cos(a) * (AR - 12), AY + Math.sin(a) * (AR - 12));
      ctx.lineTo(AX + Math.cos(a) * (AR + 12), AY + Math.sin(a) * (AR + 12));
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    const zw = this.zoneW * grow;
    ctx.beginPath();
    ctx.arc(AX, AY, AR, arcAngle(this.zoneC - zw), arcAngle(this.zoneC + zw));
    ctx.strokeStyle = darken(K.gold, 0.25);
    ctx.lineWidth = 27;
    ctx.stroke();
    ctx.strokeStyle = K.gold;
    ctx.lineWidth = 21;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(AX, AY, AR, arcAngle(this.zoneC - this.perfW * grow), arcAngle(this.zoneC + this.perfW * grow));
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 27;
    ctx.stroke();
    // dấu của nhát vừa bổ
    if (this.mark.t < 0.5) {
      const a = arcAngle(this.mark.p);
      ctx.globalAlpha = 1 - this.mark.t / 0.5;
      ctx.beginPath();
      ctx.moveTo(AX + Math.cos(a) * (AR - 22), AY + Math.sin(a) * (AR - 22));
      ctx.lineTo(AX + Math.cos(a) * (AR + 22), AY + Math.sin(a) * (AR + 22));
      ctx.strokeStyle = this.mark.j === "miss" ? K.miss : this.mark.j === "perfect" ? K.perfect : K.good;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // kim
    const a = arcAngle(this.needle);
    const inZone = Math.abs(this.needle - this.zoneC) <= this.zoneW;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    if (inZone) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, AX + ca * AR, AY + sa * AR, 46, "#fff3b0", 0.7);
      ctx.restore();
    }
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(AX + ca * (AR - 30), AY + sa * (AR - 30));
    ctx.lineTo(AX + ca * (AR + 30), AY + sa * (AR + 30));
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.strokeStyle = inZone ? "#fffbe0" : "#ff6b5a";
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.save();
    ctx.translate(AX + ca * (AR + 40), AY + sa * (AR + 40));
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(11, -8);
    ctx.lineTo(-11, -8);
    ctx.closePath();
    ink(ctx, inZone ? "#fffbe0" : "#ff6b5a", 3);
    ctx.restore();
    // tên mạch + lớp hiện tại + độ bền
    const col = this.layer === 0 ? "#cfc8be" : this.layer === 1 ? def.color : def.accent;
    // nhãn mạch nằm cao hơn cung để chữ chấm điểm (bám theo kim) không đè lên
    label(ctx, `${def.name} · ${LAYER_NAME[this.layer]} (${this.layer + 1}/3)`, AX, 112, { size: 20, color: lighten(def.color, 0.3) });
    meter(ctx, AX - 110, 128, 220, 13, this.layerHp / this.layerMax, { color: col });
    if (this.layer === 2) {
      ctx.globalAlpha = pulse(time, 6, 0.5, 1);
      sparkle(ctx, AX + 128, 230, 9, "#ffffff", time * 2);
      ctx.globalAlpha = 1;
    }
  }

  private lootRow(mat: MatId) {
    let idx = 0;
    for (const m of LOOT_ORDER) {
      if (m === mat) break;
      if ((this.loot[m] ?? 0) > 0) idx += 1;
    }
    return { x: 44, y: 126 + idx * 30 };
  }

  private drawFlyers(ctx: Ctx) {
    for (const f of this.flyers) {
      if (f.t < 0) continue;
      const u = ease.inOutQuad(clamp01(f.t / f.dur));
      const to = this.lootRow(f.mat);
      const x = lerp(f.sx, to.x, u);
      const y = lerp(f.sy, to.y, u) - Math.sin(u * Math.PI) * 150;
      drawMat(ctx, f.mat, x, y, 13 + Math.sin(u * Math.PI) * 6, f.seed);
    }
  }

  private drawSwings(ctx: Ctx, time: number) {
    const cx = STAGE_W / 2;
    const low = this.swings <= 6;
    darkPanel(ctx, cx - 110, 14, 220, 62, 18);
    label(ctx, "NHÁT CUỐC", cx - 92, 31, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    const bump = low && this.phase !== "end" ? 1 + 0.08 * Math.abs(Math.sin(time * 6)) : 1;
    label(ctx, `${Math.max(0, this.swings)}/${SWINGS}`, cx + 92, 34, { size: 26 * bump, align: "right", color: low ? K.red : K.cream });
    meter(ctx, cx - 92, 58, 184, 8, Math.max(0, this.swings) / SWINGS, { color: low ? K.red : K.gold });
  }

  /** Túi quặng: mỗi nguyên liệu đã có một dòng, quặng bay từ mạch về đây. */
  private drawLoot(ctx: Ctx) {
    const rows = LOOT_ORDER.filter((m) => (this.loot[m] ?? 0) > 0);
    if (!rows.length) return;
    // tên dài (Tinh Thể Ma Thuật...) thì nới bảng ra cho khỏi đè lên số
    const w = Math.max(190, ...rows.map((m) => 86 + MAT_BY_ID[m].name.length * 8.4));
    darkPanel(ctx, 18, 88, w, 26 + rows.length * 30, 16);
    label(ctx, "TÚI QUẶNG", 34, 103, { size: 12, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    rows.forEach((m, i) => {
      const y = 126 + i * 30;
      const b = this.rowBump[m] ?? 0;
      drawMat(ctx, m, 44, y, 11 + b * 4, i + 2);
      label(ctx, MAT_BY_ID[m].name, 64, y + 1, { size: 14, align: "left", weight: 700, lw: 3 });
      label(ctx, String(this.loot[m] ?? 0), 4 + w, y + 1, { size: 17 + b * 5, align: "right", color: b > 0 ? K.goldLight : K.cream, lw: 3.4 });
    });
  }

  private drawCards(ctx: Ctx, view: MiniView) {
    ctx.fillStyle = "rgba(30,16,36,0.42)";
    ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    label(ctx, "CHỌN MẠCH QUẶNG", STAGE_W / 2, 196, { size: 40, color: K.goldLight, lw: 8 });
    label(ctx, `Còn ${Math.max(0, this.swings)} nhát cuốc · mạch hiếm quý hơn nhưng khó bổ trúng hơn`, STAGE_W / 2, 236, { size: 17, weight: 700, lw: 3.6 });
    this.cards.forEach((id, i) => {
      const def = VEINS[id];
      const u = ease.outBack(clamp01((this.pickT - i * 0.07) / 0.3));
      const x = cardX(i);
      const y = CARD_Y + (1 - u) * 70;
      ctx.globalAlpha = clamp01(u * 1.4);
      cardButton(ctx, this.lastInp, x, y, CARD_W, CARD_H, {
        title: def.name, color: def.color, hotkey: String(i + 1),
        lines: [RARITY_NAME[def.rarity], def.hint, RARITY_STARS[def.rarity]],
      });
      // hình mẫu quặng của mạch ở góc thẻ
      const mx = x + 46;
      const my = y + CARD_H - 34;
      drawRockShape(ctx, mx, my + 18, 26, 34, "#aaa29b", i + 3);
      if (def.id === "crystal") drawShard(ctx, mx + 4, my, 11, def.color, def.accent, 0.2);
      else drawNugget(ctx, mx + 2, my + 2, 12, def.color, def.accent, i * 7);
      ctx.globalAlpha = 1;
    });
  }
}

/* ------------------------------ hình vẽ phụ ------------------------------ */

/** Cục quặng đa giác có mặt sáng. */
function drawNugget(ctx: Ctx, x: number, y: number, r: number, color: string, accent: string, seed = 0) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + hash(seed + i) * 0.5;
    const k = 0.74 + hash(seed + i * 2.3) * 0.34;
    const px = x + Math.cos(a) * r * k;
    const py = y + Math.sin(a) * r * k * 0.88;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ink(ctx, color, Math.max(1.6, r * 0.16));
  ctx.beginPath();
  ctx.moveTo(x - r * 0.42, y - r * 0.3);
  ctx.lineTo(x + r * 0.1, y - r * 0.46);
  ctx.lineTo(x - r * 0.1, y + r * 0.04);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
}

/** Mảnh tinh thể nhọn. */
function drawShard(ctx: Ctx, x: number, y: number, r: number, color: string, accent: string, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.5);
  ctx.lineTo(r * 0.56, -r * 0.5);
  ctx.lineTo(r * 0.42, r * 0.8);
  ctx.lineTo(-r * 0.42, r * 0.8);
  ctx.lineTo(-r * 0.56, -r * 0.5);
  ctx.closePath();
  ink(ctx, color, Math.max(1.6, r * 0.16));
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.5);
  ctx.lineTo(r * 0.1, -r * 0.45);
  ctx.lineTo(r * 0.04, r * 0.8);
  ctx.lineTo(-r * 0.42, r * 0.8);
  ctx.lineTo(-r * 0.56, -r * 0.5);
  ctx.closePath();
  ctx.fillStyle = alpha(accent, 0.55);
  ctx.fill();
  ctx.restore();
}

/** Icon nguyên liệu khai khoáng: đá, than, quặng, tinh thể, kim cương. */
function drawMat(ctx: Ctx, mat: MatId, x: number, y: number, r: number, seed = 0) {
  const def = MAT_BY_ID[mat];
  if (mat === "magic_crystal") drawShard(ctx, x, y + r * 0.2, r * 0.82, def.color, def.accent, 0.18);
  else if (mat === "diamond_shard") {
    ctx.beginPath();
    ctx.moveTo(x - r, y - r * 0.25);
    ctx.lineTo(x - r * 0.5, y - r * 0.8);
    ctx.lineTo(x + r * 0.5, y - r * 0.8);
    ctx.lineTo(x + r, y - r * 0.25);
    ctx.lineTo(x, y + r);
    ctx.closePath();
    ink(ctx, def.color, Math.max(1.6, r * 0.16));
    ctx.beginPath();
    ctx.moveTo(x - r * 0.5, y - r * 0.8);
    ctx.lineTo(x, y - r * 0.25);
    ctx.lineTo(x - r, y - r * 0.25);
    ctx.closePath();
    ctx.fillStyle = def.accent;
    ctx.fill();
  } else drawNugget(ctx, x, y, r, def.color, def.accent, seed);
}

/** Cụm pha lê hậu cảnh, lấp lánh theo thời gian. */
function drawCluster(ctx: Ctx, x: number, y: number, s: number, color: string, time: number, seed: number) {
  const c = mix(color, "#4b3447", 0.3);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, x, y - 20 * s, 90 * s, color, 0.16 + 0.05 * Math.sin(time * 1.7 + seed));
  ctx.restore();
  const shards: [number, number, number][] = [[-22, 20, -0.5], [0, 30, 0], [20, 22, 0.45], [-8, 16, -0.15]];
  for (const [dx, r, rot] of shards) drawShard(ctx, x + dx * s, y - r * s * 0.7, r * s, c, lighten(color, 0.5), rot);
  const tw = Math.sin(time * 2.4 + seed * 1.3);
  if (tw > 0.35) sparkle(ctx, x + (hash(seed) - 0.5) * 40 * s, y - (30 + hash(seed + 2) * 40) * s, (5 + 7 * tw) * s, "#ffffff", time);
}

/** Đèn lồng treo dây, đung đưa nhẹ, toả quầng sáng ấm. */
function drawLantern(ctx: Ctx, x: number, y0: number, len: number, time: number, phase: number) {
  const sw = Math.sin(time * 1.3 + phase) * 0.07;
  ctx.save();
  ctx.translate(x, y0);
  ctx.rotate(sw);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, len);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, 0, len + 22, 150, "#ffc46a", 0.5 + 0.06 * Math.sin(time * 9 + phase));
  ctx.restore();
  roundRectPath(ctx, -15, len, 30, 8, 3);
  ink(ctx, "#6b5560", 2.6);
  roundRectPath(ctx, -13, len + 8, 26, 30, 7);
  ink(ctx, "#ffe08a", 2.8);
  ctx.fillStyle = "#fff8d6";
  ellipsePath(ctx, 0, len + 24, 5, 8);
  ctx.fill();
  roundRectPath(ctx, -15, len + 38, 30, 7, 3);
  ink(ctx, "#6b5560", 2.6);
  ctx.restore();
}

export const create: MiniFactory = (env) => new MiningGame(env);
