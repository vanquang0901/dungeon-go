/**
 * Câu Cá Hồ Trăng (Group A). Một buổi câu có 5 mồi, mỗi mồi là một lượt:
 *
 *   ngắm → lấy lực → phao bay → chờ (cá rỉa / cắn) → giằng co → kéo lên
 *
 * Kỹ năng nằm ở ba chỗ: thả lực đúng lúc để phao rơi trúng bóng cá mình muốn,
 * giật đúng khi phao chìm hẳn (không phải lúc cá rỉa), và giữ cá trong khung
 * xanh khi giằng co. Loài cá, độ khoẻ và kiểu vùng vẫy lấy từ `meta/collections`.
 */

import { clamp, clamp01, ease, lerp, TAU } from "../core/math";
import {
  BAIT_BY_ID, BAITS, FISH, FISH_RARITY, ROD_BY_ID, RODS, type BaitDef, type FishDef, type RodDef,
} from "../meta/collections";
import type { MatBag } from "../meta/materials";
import { type Ctx, drawGlow, ellipsePath, ink, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import { drawFish } from "../render/fishArt";
import {
  banner, drawHero, hash, hints, hudTop, K, label, meter, MiniFx, paintClouds, paintHills, paintMoon, paintMotes,
  paintSky, paintStars, paintSun, paintTreeline, paintVignette, paintWater, panel, pulse,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

type Phase = "aim" | "charge" | "fly" | "wait" | "reel" | "catch" | "lost" | "end";

interface Shadow {
  fish: FishDef;
  x: number;
  y: number;
  vx: number;
  seed: number;
  life: number;
  age: number;
  /** Bóng cá lạ (sự kiện cá hiếm): phát sáng, chỉ ở lại ít giây. */
  rare: boolean;
}

export interface Catch {
  id: string;
  size: number;
  perfect: boolean;
  points: number;
}

/** Trạng thái một lượt mồi trên thanh mồi: chưa dùng, đang dùng, đã bắt, đã mất. */
type Slot = { state: "ready" | "live" | "lost" } | { state: "fish"; fish: FishDef };

const BAITS_PER_RUN = 5;
const HERO_X = 286;
const HERO_Y = 594;
const WATER_TOP = 322;
const BOB_Y = 506;
const CAST_X0 = 430;
const CAST_X1 = 1180;
/** Ranh giới ba vùng nước theo trục x. */
const ZONE_X = [660, 920];
const ZONE_NAME = ["Gần bờ", "Giữa hồ", "Vùng sâu"];
const SNAP = 62;
const IDLE_LIMIT = 30;
const REEL_LIMIT = 40;

interface Palette {
  sky: [number, string][];
  hill: string;
  hill2: string;
  tree: string;
  treeLight: string;
  water: string;
  deep: string;
  cloud: string;
  shade: string;
}

const PALETTES: Palette[] = [
  { sky: [[0, "#7ecbf2"], [0.5, "#bfe8f7"], [1, "#eaf8ee"]], hill: "#9fd6a0", hill2: "#7cc08a", tree: "#5aa873", treeLight: "#7cc58a", water: "#6fc7e0", deep: "#2f7fb5", cloud: "#ffffff", shade: "rgba(0,0,0,0)" },
  { sky: [[0, "#5a6fc2"], [0.45, "#f09a8a"], [1, "#ffd9a0"]], hill: "#b98aa6", hill2: "#96708f", tree: "#6b5a86", treeLight: "#8a739c", water: "#e8a08a", deep: "#5a5a9e", cloud: "#ffd7c4", shade: "rgba(90,40,70,0.10)" },
  { sky: [[0, "#141a3d"], [0.55, "#2a3a7a"], [1, "#4a66a8"]], hill: "#33508a", hill2: "#28406f", tree: "#1f335c", treeLight: "#2e4a7a", water: "#3d6fb0", deep: "#16224e", cloud: "#5a70b0", shade: "rgba(10,14,50,0.22)" },
];

/** Thông số theo buổi câu: số lần rỉa giả, cửa sổ giật, cửa sổ giật hoàn hảo, hệ số khoẻ. */
const TIERS = [
  { nib: [0, 1], win: 0.95, perfect: 0.42, strength: 1, charge: 0.8 },
  { nib: [0, 2], win: 0.8, perfect: 0.38, strength: 1.06, charge: 0.92 },
  { nib: [1, 3], win: 0.68, perfect: 0.34, strength: 1.12, charge: 1.04 },
];

const zoneOf = (x: number) => (x < ZONE_X[0] ? 0 : x < ZONE_X[1] ? 1 : 2);
const castX = (power: number) => lerp(CAST_X0, CAST_X1, clamp01(power));

export class FishingGame implements MiniGame {
  done = false;
  score = 0;
  phase: Phase = "aim";
  /** Thời gian trong pha hiện tại. */
  pt = 0;
  baitsLeft = BAITS_PER_RUN;
  streak = 0;
  bestStreak = 0;
  catches: Catch[] = [];
  lost = 0;
  perfects = 0;
  goldEarned = 0;
  loot: MatBag = {};

  // lấy lực
  power = 0;
  private powerDir = 1;
  landX = CAST_X0;

  // chờ
  shadows: Shadow[] = [];
  private hooked: FishDef | null = null;
  private hookedSize = 0;
  private hookedRare = false;
  /** Vị trí bóng cá đang bơi tới phao. */
  private lure = { x: 0, y: 0, x0: 0, y0: 0, dur: 1 };
  private nibbles: number[] = [];
  private nibbleDip = 0;
  biteAt = 0;
  /** Thời gian kể từ lúc phao chìm hẳn; < 0 khi chưa cắn. */
  biteT = -1;

  // giằng co (toạ độ thước 0 = đáy, 1 = đỉnh)
  fishPos = 0.3;
  private fishTarget = 0.3;
  private fishRate = 2;
  private fishTimer = 0;
  private fishMode = 0;
  private modeT = 0;
  private fishVisible = 1;
  framePos = 0;
  private frameVel = 0;
  frameH = 0.3;
  progress = 0.3;
  private strength = 0.2;
  private hookPerfect = false;
  private outT = 0;
  private inside = false;
  private thrashT = -1;
  private reelTick = 0;

  // kết quả lượt
  private card: Catch | null = null;
  private cardNew = false;
  private lostText = "";
  private endText = "HẾT MỒI!";
  private idleT = 0;
  private rareT: number;
  private notice = { text: "", t: 9 };
  private slots: Slot[] = [];
  private readonly seen: Set<string>;
  private readonly bait: BaitDef;
  private readonly rod: RodDef;
  private readonly cfg: (typeof TIERS)[number];
  private readonly pal: Palette;
  private readonly fx = new MiniFx();
  private readonly probe = { rx: 0, ry: 0, lx: 0, ly: 0, ang: 0, k: 1 };
  private tip = { x: HERO_X + 120, y: HERO_Y - 170 };
  private time = 0;
  private castAnim = 1;
  private catAnim = 0;

  constructor(private readonly env: MiniEnv) {
    const tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[tier];
    this.pal = PALETTES[tier];
    this.bait = BAIT_BY_ID[String(env.options.bait)] ?? BAITS[0];
    this.rod = ROD_BY_ID[String(env.options.rod)] ?? RODS[0];
    this.seen = new Set(Array.isArray(env.options.seen) ? env.options.seen : []);
    for (let i = 0; i < BAITS_PER_RUN; i++) this.slots.push({ state: "ready" });
    this.rareT = env.rng.range(14, 22);
    for (let z = 0; z < 3; z++) for (let i = 0; i < 2; i++) this.spawnShadow(z, true);
  }

  private get tier() {
    return clamp(Math.round(this.env.tier), 0, 2);
  }

  /* ------------------------------- chọn cá -------------------------------- */

  private roll(zone: number, minOrder = 0): FishDef | null {
    const pool = FISH.filter(
      (f) => f.zones.includes(zone) && f.tiers.includes(this.tier) && FISH_RARITY[f.rarity].order >= minOrder && this.bait.rarityBoost[f.rarity] > 0,
    );
    if (!pool.length) return null;
    return this.env.rng.weighted(pool, (f) => f.weight * this.bait.rarityBoost[f.rarity]);
  }

  private spawnShadow(zone: number, initial = false, rare = false) {
    const fish = this.roll(zone, rare ? 2 : 0);
    if (!fish) return;
    const r = this.env.rng;
    const x0 = zone === 0 ? CAST_X0 - 10 : ZONE_X[zone - 1] + 20;
    const x1 = zone === 2 ? CAST_X1 + 30 : ZONE_X[zone] - 20;
    this.shadows.push({
      fish, x: r.range(x0, x1), y: r.range(446, 590), vx: r.range(14, 34) * (r.chance(0.5) ? 1 : -1) * (rare ? 0.5 : 1),
      seed: r.range(0, 100), life: rare ? 11 : r.range(11, 22), age: initial ? 2 : 0, rare,
    });
  }

  /* -------------------------------- cập nhật ------------------------------ */

  update(dt: number, inp: MiniInput) {
    this.time += dt;
    this.pt += dt;
    this.fx.update(dt);
    this.notice.t += dt;
    this.castAnim = Math.min(1, this.castAnim + dt / 0.38);
    this.catAnim = Math.max(0, this.catAnim - dt);
    this.nibbleDip = Math.max(0, this.nibbleDip - dt * 3.2);
    this.updateShadows(dt);
    const pressed = inp.actionP || inp.downP;
    const held = inp.action || inp.down;
    switch (this.phase) {
      case "aim":
        this.idleT += dt;
        if (pressed) {
          this.idleT = 0;
          this.phase = "charge";
          this.pt = 0;
          this.power = 0;
          this.powerDir = 1;
        } else if (this.idleT > IDLE_LIMIT) this.finish("HẾT BUỔI CÂU");
        break;
      case "charge":
        this.power += this.powerDir * this.cfg.charge * dt;
        if (this.power >= 1) {
          this.power = 1;
          this.powerDir = -1;
        } else if (this.power <= 0) {
          this.power = 0;
          this.powerDir = 1;
        }
        if (Math.floor(this.pt * 9) !== Math.floor((this.pt - dt) * 9)) this.env.note(-5 + Math.round(this.power * 12), 0.05, 0.035);
        if (!held || this.pt > 7) this.cast();
        break;
      case "fly":
        if (this.pt >= this.flyDur()) this.land();
        break;
      case "wait":
        this.updateWait(dt, pressed);
        break;
      case "reel":
        this.updateReel(dt, held);
        break;
      case "catch":
        if (this.pt > 2.6 || (this.pt > 1.1 && pressed)) this.next();
        break;
      case "lost":
        if (this.pt > 1.25) this.next();
        break;
      case "end":
        if (this.pt > 1.5) this.done = true;
        break;
    }
  }

  private flyDur() {
    return 0.5 + 0.28 * this.power;
  }

  private cast() {
    this.landX = castX(this.power);
    this.phase = "fly";
    this.pt = 0;
    this.castAnim = 0;
    this.baitsLeft--;
    this.slots[BAITS_PER_RUN - 1 - this.baitsLeft] = { state: "live" };
    this.env.sfx("whoosh", 0.7);
  }

  private land() {
    const r = this.env.rng;
    this.env.sfx("splash", 0.7);
    this.fx.ring(this.landX, BOB_Y, "#ffffff", 6, 46, 0.5, 4);
    this.fx.burst(this.landX, BOB_Y, { n: 9, kind: "drop", color: ["#ffffff", "#bfe8ff"], speed: 190, angle: -Math.PI / 2, spread: 1.3, gravity: 620, life: 0.55, r: 4 });
    // cá nào gần phao nhất sẽ bơi tới; không có thì gọi một con trong vùng
    let best: Shadow | null = null;
    for (const s of this.shadows) {
      const d = Math.abs(s.x - this.landX);
      if (d > SNAP || s.age < 0.4 || s.life < 0.4) continue;
      if (!best || (s.rare && !best.rare) || (s.rare === best.rare && d < Math.abs(best.x - this.landX))) best = s;
    }
    let from: { x: number; y: number };
    if (best) {
      this.hooked = best.fish;
      this.hookedRare = best.rare;
      from = { x: best.x, y: best.y };
      this.shadows.splice(this.shadows.indexOf(best), 1);
    } else {
      this.hooked = this.roll(zoneOf(this.landX)) ?? FISH[0];
      this.hookedRare = false;
      const a = r.range(0, TAU);
      from = { x: this.landX + Math.cos(a) * 170, y: clamp(BOB_Y + Math.sin(a) * 60, 440, 600) };
    }
    const f = this.hooked;
    this.hookedSize = Math.round(lerp(f.size[0], f.size[1], Math.pow(r.next(), 1.4)));
    const dist = Math.hypot(from.x - this.landX, from.y - BOB_Y);
    const approach = (best ? 0.5 + dist / 110 : r.range(2.2, 4.6)) / this.bait.biteSpeed;
    this.lure = { x: from.x, y: from.y, x0: from.x, y0: from.y, dur: approach };
    // lịch rỉa mồi rồi cắn thật
    const nib = r.int(this.cfg.nib[0], this.cfg.nib[1]);
    this.nibbles = [];
    let t = approach + r.range(0.35, 0.8);
    for (let i = 0; i < nib; i++) {
      this.nibbles.push(t);
      t += r.range(0.75, 1.5);
    }
    this.biteAt = t;
    this.biteT = -1;
    this.phase = "wait";
    this.pt = 0;
  }

  private updateWait(dt: number, pressed: boolean) {
    const u = clamp01(this.pt / this.lure.dur);
    // bóng cá bơi tới rồi lượn quanh phao
    const tx = this.landX + Math.cos(this.time * 2.2) * 26 * u;
    const ty = BOB_Y + 8 + Math.sin(this.time * 2.2) * 9 * u;
    this.lure.x = lerp(this.lure.x0, tx, ease.inOutQuad(u));
    this.lure.y = lerp(this.lure.y0, ty, ease.inOutQuad(u));
    if (this.biteT < 0) {
      while (this.nibbles.length && this.pt >= this.nibbles[0]) {
        this.nibbles.shift();
        this.nibbleDip = 1;
        this.env.sfx("tick", 0.5);
        this.fx.ring(this.landX, BOB_Y, "rgba(255,255,255,0.8)", 4, 24, 0.35, 3);
      }
      if (this.pt >= this.biteAt) {
        this.biteT = 0;
        this.env.sfx("splash", 0.9);
        this.env.sfx("telegraph", 0.6);
        this.fx.ring(this.landX, BOB_Y, "#ffe58a", 8, 70, 0.4, 6);
        this.fx.burst(this.landX, BOB_Y, { n: 7, kind: "drop", color: "#ffffff", speed: 220, angle: -Math.PI / 2, spread: 1.2, gravity: 700, life: 0.5, r: 4 });
      } else if (pressed && this.pt > 0.35) {
        this.lose("Giật sớm quá! Cá bơi mất rồi");
      }
      return;
    }
    this.biteT += dt;
    if (pressed) this.hook();
    else if (this.biteT > this.cfg.win) this.lose("Chậm tay! Cá ăn mất mồi");
  }

  private hook() {
    const f = this.hooked!;
    this.hookPerfect = this.biteT <= this.cfg.perfect;
    this.strength = clamp(f.strength * this.bait.strength * this.cfg.strength, 0.02, 1.15);
    this.frameH = clamp(0.34 * this.rod.bar * (1 - 0.4 * this.strength), 0.17, 0.45);
    this.framePos = 0.12;
    this.frameVel = 0;
    this.fishPos = 0.3;
    this.fishTarget = 0.34;
    this.fishTimer = 0.5;
    this.fishMode = 0;
    this.modeT = 0;
    this.fishVisible = 1;
    this.progress = this.hookPerfect ? 0.45 : 0.3;
    this.outT = 0;
    this.thrashT = -1;
    this.reelTick = 0;
    this.phase = "reel";
    this.pt = 0;
    this.env.sfx("reel", 0.7);
    if (this.hookPerfect) {
      this.fx.text(this.landX, BOB_Y - 70, "GIẬT HOÀN HẢO!", K.perfect, 30);
      this.fx.burst(this.landX, BOB_Y - 20, { n: 14, kind: "spark", color: [K.perfect, "#ffffff"], speed: 300, gravity: 200, r: 9 });
      this.env.note(12, 0.2, 0.12);
    } else this.fx.text(this.landX, BOB_Y - 70, "Dính câu!", K.cream, 26);
    this.fx.shake(5, 0.2);
  }

  /** Cá chọn điểm muốn tới trên thước theo kiểu vùng vẫy của loài. */
  private steerFish(dt: number) {
    const r = this.env.rng;
    const f = this.hooked!;
    const S = this.strength;
    this.fishTimer -= dt;
    this.modeT += dt;
    let behavior = f.behavior;
    if (behavior === "dragon") {
      // cá rồng đổi bài liên tục và quẫy mạnh làm tuột khung
      if (this.modeT > 2.6) {
        this.modeT = 0;
        this.fishMode = (this.fishMode + 1) % 3;
      }
      behavior = this.fishMode === 0 ? "zigzag" : this.fishMode === 1 ? "darter" : "jumper";
      if (this.thrashT < 0 && r.chance(dt / 4.2)) this.thrashT = 0;
    }
    this.fishVisible = 1;
    switch (behavior) {
      case "calm":
        this.fishRate = 1.4 + S * 1.6;
        if (this.fishTimer <= 0) {
          this.fishTimer = r.range(1.1, 2.1);
          this.fishTarget = clamp(this.fishPos + r.range(-0.26, 0.26), 0.08, 0.9);
        }
        break;
      case "sinker":
        this.fishRate = 1.8 + S * 1.8;
        if (this.fishTimer <= 0) {
          const surge = this.fishTarget < 0.42 && r.chance(0.45);
          this.fishTimer = surge ? r.range(0.5, 0.8) : r.range(1.2, 2.2);
          this.fishTarget = surge ? r.range(0.5, 0.82) : r.range(0.06, 0.36);
        }
        break;
      case "jumper":
        if (this.fishTimer <= 0) {
          const up = this.fishRate < 5;
          this.fishRate = up ? 5.2 + S * 2.2 : 2.2;
          this.fishTimer = up ? r.range(0.34, 0.5) : r.range(1.2, 2.2);
          this.fishTarget = up ? clamp(this.fishPos + r.range(0.28, 0.44), 0.1, 0.95) : r.range(0.1, 0.5);
        }
        break;
      case "zigzag": {
        this.fishRate = 2.6 + S * 1.6;
        if (this.fishTimer <= 0) {
          this.fishTimer = r.range(0.85, 1.25) / (0.8 + S * 0.3);
          const c = 0.5 + Math.sin(this.pt * 0.6) * 0.16;
          this.fishTarget = clamp(c + (this.fishTarget > c ? -1 : 1) * r.range(0.13, 0.2 + S * 0.05), 0.06, 0.94);
        }
        break;
      }
      case "darter":
        if (this.fishTimer <= 0) {
          const dart = this.fishRate < 6;
          this.fishRate = dart ? 6 + S * 2.5 : 1.4;
          this.fishTimer = dart ? 0.45 : r.range(1.2, 2.1);
          if (dart) {
            const far = this.fishPos > 0.5 ? r.range(0.1, this.fishPos - 0.26) : r.range(this.fishPos + 0.26, 0.9);
            this.fishTarget = clamp(far, 0.06, 0.94);
          }
        }
        break;
      case "ghost": {
        // nhịp đều như con lắc, nhưng cá tàng hình theo chu kỳ
        this.fishRate = 9;
        this.fishTarget = 0.5 + 0.3 * Math.sin(this.pt * 1.9);
        const cyc = this.pt % 3.3;
        this.fishVisible = cyc < 1.9 ? 1 : cyc < 2.15 ? 1 - (cyc - 1.9) / 0.25 : cyc > 3.05 ? (cyc - 3.05) / 0.25 : 0;
        break;
      }
    }
    this.fishPos = clamp(this.fishPos + (this.fishTarget - this.fishPos) * Math.min(1, this.fishRate * dt), 0.03, 0.97);
  }

  private updateReel(dt: number, held: boolean) {
    this.steerFish(dt);
    // khung xanh: giữ để nâng, thả để hạ
    this.frameVel = clamp(this.frameVel + (held ? 4.4 : -3.6) * dt, -1.9, 1.9);
    if (this.thrashT >= 0) {
      this.thrashT += dt;
      if (this.thrashT > 0.55) {
        this.frameVel = -1.1;
        this.thrashT = -1;
        this.fx.shake(8, 0.25);
        this.env.sfx("hitHeavy", 0.5);
      }
    }
    this.framePos += this.frameVel * dt;
    const top = 1 - this.frameH;
    if (this.framePos <= 0) {
      this.framePos = 0;
      this.frameVel = this.frameVel < -0.5 ? -this.frameVel * 0.28 : 0;
    }
    if (this.framePos >= top) {
      this.framePos = top;
      this.frameVel = Math.min(0, this.frameVel);
    }
    this.inside = this.fishPos >= this.framePos - 0.012 && this.fishPos <= this.framePos + this.frameH + 0.012;
    if (this.inside) this.progress += (0.36 - 0.12 * this.strength) * dt;
    else {
      this.progress -= (0.12 + 0.2 * this.strength) * this.rod.drain * dt;
      if (this.pt > 0.6) this.outT += dt;
    }
    this.reelTick -= dt;
    if (this.reelTick <= 0) {
      this.reelTick = this.inside ? 0.16 : 0.5;
      if (this.inside) this.env.note(Math.round(this.progress * 12), 0.05, 0.04);
      // cá quẫy làm nước bắn lên
      this.fx.burst(this.lure.x, BOB_Y, { n: 2, kind: "drop", color: "#ffffff", speed: 150, angle: -Math.PI / 2, spread: 1.4, gravity: 600, life: 0.45, r: 3 });
    }
    // bóng cá quẫy quanh phao theo vị trí trên thước
    this.lure.x = this.landX + Math.sin(this.time * 7) * 18 + (this.fishPos - 0.5) * 60;
    this.lure.y = BOB_Y + 10 + Math.cos(this.time * 5) * 8;
    if (this.progress >= 1) this.landFish();
    else if (this.progress <= 0 || this.pt > REEL_LIMIT) this.lose("Cá giật đứt dây!");
  }

  private landFish() {
    const f = this.hooked!;
    const perfect = this.hookPerfect && this.outT <= 0.5;
    const span = Math.max(1, f.size[1] - f.size[0]);
    const sizeK = 0.8 + 0.6 * ((this.hookedSize - f.size[0]) / span);
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const mult = Math.min(1.6, 1 + 0.15 * (this.streak - 1));
    const points = Math.round(f.value * sizeK * (perfect ? 1.5 : 1) * mult);
    this.score += points;
    this.goldEarned += Math.round(f.value * sizeK * 0.35);
    for (const [id, n] of Object.entries(f.loot)) this.loot[id as keyof MatBag] = (this.loot[id as keyof MatBag] ?? 0) + (n ?? 0);
    if (perfect) {
      this.perfects++;
      // cá Khá trở lên mới đủ lớn để gỡ thêm một chiếc vảy nguyên vẹn
      if (FISH_RARITY[f.rarity].order >= 1) this.loot.fish_scale = (this.loot.fish_scale ?? 0) + 1;
    }
    this.card = { id: f.id, size: this.hookedSize, perfect, points };
    this.cardNew = !this.seen.has(f.id);
    this.seen.add(f.id);
    this.catches.push(this.card);
    this.slots[BAITS_PER_RUN - 1 - this.baitsLeft] = { state: "fish", fish: f };
    this.phase = "catch";
    this.pt = 0;
    this.catAnim = 1.4;
    const order = FISH_RARITY[f.rarity].order;
    this.env.sfx(order >= 3 ? "fanfare" : "loot", 0.8);
    this.env.sfx("splash", 0.8);
    this.fx.burst(this.lure.x, BOB_Y, { n: 16, kind: "drop", color: ["#ffffff", "#bfe8ff"], speed: 320, angle: -Math.PI / 2, spread: 1.5, gravity: 700, life: 0.7, r: 5 });
    this.fx.ring(this.lure.x, BOB_Y, "#ffffff", 10, 90, 0.5, 6);
    if (order >= 2) this.fx.flash(FISH_RARITY[f.rarity].color, 0.25);
  }

  private lose(text: string) {
    this.streak = 0;
    this.lost++;
    this.lostText = text;
    this.slots[BAITS_PER_RUN - 1 - this.baitsLeft] = { state: "lost" };
    this.phase = "lost";
    this.pt = 0;
    this.biteT = -1;
    this.env.sfx("fail", 0.6);
    this.fx.text(this.landX, BOB_Y - 60, text, K.miss, 24, 1.2);
  }

  private next() {
    this.hooked = null;
    this.card = null;
    this.biteT = -1;
    this.idleT = 0;
    if (this.baitsLeft <= 0) this.finish("HẾT MỒI!");
    else {
      this.phase = "aim";
      this.pt = 0;
    }
  }

  private finish(text: string) {
    if (this.phase === "end") return;
    this.endText = text;
    this.phase = "end";
    this.pt = 0;
    this.env.sfx(this.catches.length ? "waveClear" : "fail", 0.6);
  }

  finishEarly() {
    this.done = true;
  }

  private updateShadows(dt: number) {
    for (let i = this.shadows.length - 1; i >= 0; i--) {
      const s = this.shadows[i];
      s.age += dt;
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += Math.sin(this.time * 0.8 + s.seed) * 5 * dt;
      const z = zoneOf(clamp(s.x, CAST_X0, CAST_X1));
      const lo = z === 0 ? CAST_X0 - 20 : ZONE_X[z - 1] - 30;
      const hi = z === 2 ? CAST_X1 + 40 : ZONE_X[z] + 30;
      if ((s.x < lo && s.vx < 0) || (s.x > hi && s.vx > 0)) s.vx = -s.vx;
      if (s.life <= 0) {
        this.shadows.splice(i, 1);
        if (!s.rare) this.spawnShadow(z);
      }
    }
    // sự kiện cá hiếm: một bóng cá lạ phát sáng ghé qua vùng nước xa
    this.rareT -= dt;
    if (this.rareT <= 0 && this.phase !== "end") {
      this.rareT = this.env.rng.range(20, 32);
      if (!this.shadows.some((s) => s.rare)) {
        const before = this.shadows.length;
        this.spawnShadow(this.tier === 0 ? 1 : 2, false, true);
        if (this.shadows.length > before) {
          this.notice = { text: "Một bóng cá lạ vừa xuất hiện ngoài xa!", t: 0 };
          this.env.sfx("spawn", 0.5);
        }
      }
    }
  }

  /* -------------------------------- kết quả ------------------------------- */

  outcome(): MiniOutcome {
    const real = this.catches.filter((c) => c.id !== "boot").length;
    const big = this.catches.reduce<Catch | null>((b, c) => (!b || c.points > b.points ? c : b), null);
    const bigFish = big ? FISH.find((f) => f.id === big.id) : null;
    return {
      score: this.score,
      success: this.catches.length > 0,
      stats: [
        { label: "Cá bắt được", value: `${this.catches.length}/${BAITS_PER_RUN}` },
        { label: "Bắt Hoàn Hảo", value: String(this.perfects) },
        { label: "Chuỗi dài nhất", value: String(this.bestStreak) },
        { label: "Mẻ lớn nhất", value: bigFish && big ? `${bigFish.name} ${big.size} cm` : "Chưa có" },
      ],
      loot: { ...this.loot },
      gold: this.goldEarned,
      events: real > 0 ? [{ type: "fish", n: real }] : [],
      detail: { catches: this.catches.map((c) => ({ id: c.id, size: c.size, perfect: c.perfect })) },
    };
  }

  /** Dữ liệu cho bot chơi thử (test cân bằng). */
  ai() {
    return {
      phase: this.phase, power: this.power, landX: castX(this.power), shadows: this.shadows.map((s) => ({ x: s.x, rare: s.rare, len: s.fish.size[1] })),
      bite: this.biteT >= 0, fishPos: this.fishPos, framePos: this.framePos, frameVel: this.frameVel, frameH: this.frameH, visible: this.fishVisible > 0.5,
    };
  }

  /* ---------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const p = this.pal;
    const night = this.tier === 2;
    ctx.save();
    ctx.translate(this.fx.ox, this.fx.oy);
    paintSky(ctx, view, p.sky, view.top, WATER_TOP + 30);
    if (night) {
      paintStars(ctx, view, time, 70, 3, 290);
      paintMoon(ctx, 980, 120, 54);
    } else paintSun(ctx, this.tier === 1 ? 900 : 1010, this.tier === 1 ? 250 : 120, this.tier === 1 ? 64 : 52, this.tier === 1 ? "#ffe2a8" : "#fff3b0", this.tier === 1 ? "#ffb07a" : "#ffd98a");
    paintClouds(ctx, view, time, { y: 110, n: 5, color: p.cloud, alpha: night ? 0.35 : 0.85, seed: 4 });
    paintHills(ctx, view, { baseY: 262, amp: 46, color: p.hill, seed: 2, wave: 340 });
    paintHills(ctx, view, { baseY: 296, amp: 26, color: p.hill2, seed: 7, wave: 220 });
    paintTreeline(ctx, view, { baseY: WATER_TOP + 6, color: p.tree, light: p.treeLight, seed: 5, size: 52, pines: 0.35 });
    paintWater(ctx, view, time, { y0: WATER_TOP, top: p.water, bottom: p.deep, ripples: 22, sparkles: night ? 14 : 9, seed: 2 });
    this.paintDepth(ctx, view, time);
    this.paintShadows(ctx, time);
    this.paintLanding(ctx, time);
    this.paintBank(ctx, view, time);
    this.paintLineAndBobber(ctx, time);
    this.paintHero(ctx, time);
    if (night) paintMotes(ctx, view, time, 22, "#d6ffb0", 3);
    if (p.shade !== "rgba(0,0,0,0)") {
      ctx.fillStyle = p.shade;
      ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    }
    this.fx.draw(ctx);
    this.paintCatchFlight(ctx, time);
    paintVignette(ctx, view, night ? 0.5 : 0.28);
    ctx.restore();
    this.paintUi(ctx, view, time);
    this.fx.drawFlash(ctx, view);
  }

  /** Nước tối dần về phía xa bờ, cọc phao đánh dấu ba vùng, vệt sáng của mặt trời / trăng. */
  private paintDepth(ctx: Ctx, view: MiniView, time: number) {
    const bottom = Math.max(view.bottom, STAGE_H);
    const g = ctx.createLinearGradient(CAST_X0 - 80, 0, CAST_X1 + 100, 0);
    g.addColorStop(0, "rgba(10,30,80,0)");
    g.addColorStop(1, "rgba(10,30,80,0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(view.left, WATER_TOP, view.right - view.left, bottom - WATER_TOP);
    // vệt sáng phản chiếu
    const sx = this.tier === 1 ? 900 : this.tier === 2 ? 980 : 1010;
    ctx.fillStyle = this.tier === 2 ? "rgba(230,240,255,0.16)" : "rgba(255,244,200,0.2)";
    for (let i = 0; i < 9; i++) {
      const y = WATER_TOP + 8 + i * 15;
      const w = 30 + i * 13 + Math.sin(time * 2 + i) * 8;
      roundRectPath(ctx, sx - w / 2 + Math.sin(time * 1.3 + i * 0.7) * 6, y, w, 5, 2.5);
      ctx.fill();
    }
    // lá súng gần bờ
    for (let i = 0; i < 6; i++) {
      const x = 390 + hash(i * 3.1) * 250;
      const y = 430 + hash(i * 7.7) * 220;
      const s = 13 + hash(i) * 9;
      ctx.save();
      ctx.translate(x + Math.sin(time * 0.7 + i) * 3, y);
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.5, 0, 0.35, TAU - 0.15);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ink(ctx, i % 2 ? "#7cc576" : "#6bb86a", 2.4);
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.arc(s * 0.2, -s * 0.2, s * 0.24, 0, TAU);
        ink(ctx, "#ffb7cf", 2);
      }
      ctx.restore();
    }
    // cọc phao giữa các vùng
    for (let i = 0; i < 2; i++) {
      const x = ZONE_X[i];
      const y = 432 + Math.sin(time * 1.6 + i) * 2;
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ellipsePath(ctx, x, y + 14, 15, 5);
      ctx.fill();
      roundRectPath(ctx, x - 3, y - 26, 6, 40, 3);
      ink(ctx, "#b98a5a", 2.4);
      ctx.beginPath();
      ctx.moveTo(x + 3, y - 26);
      ctx.lineTo(x + 26 + Math.sin(time * 3 + i) * 2, y - 19);
      ctx.lineTo(x + 3, y - 12);
      ctx.closePath();
      ink(ctx, i ? "#b07be6" : "#62a8e8", 2.4);
    }
    if (this.phase === "aim" || this.phase === "charge") {
      ctx.globalAlpha = 0.8;
      const xs = [(CAST_X0 + ZONE_X[0]) / 2, (ZONE_X[0] + ZONE_X[1]) / 2, (ZONE_X[1] + CAST_X1) / 2];
      for (let i = 0; i < 3; i++) label(ctx, ZONE_NAME[i], xs[i], 404, { size: 15, weight: 700, lw: 3 });
      ctx.globalAlpha = 1;
    }
  }

  private shadowLen(f: FishDef) {
    return clamp(30 + (f.size[0] + f.size[1]) * 0.26, 34, 104);
  }

  private paintShadows(ctx: Ctx, time: number) {
    for (const s of this.shadows) {
      const a = clamp01(s.age / 0.8) * clamp01(s.life / 0.8);
      const len = this.shadowLen(s.fish);
      if (s.rare) {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, s.x, s.y, len * (0.9 + 0.12 * Math.sin(time * 5)), FISH_RARITY[s.fish.rarity].color, 0.4 * a);
        ctx.globalCompositeOperation = "source-over";
        sparkle(ctx, s.x + Math.sin(time * 3) * len * 0.5, s.y - 12 + Math.cos(time * 4) * 6, 7 * a, "#ffffff", time * 2);
        sparkle(ctx, s.x - len * 0.4, s.y + 8, 5 * a * pulse(time, 6), "#ffe58a", time);
      }
      drawFish(ctx, s.fish, s.x, s.y, len, { shadow: true, flip: s.vx < 0 ? -1 : 1, time: time + s.seed, alpha: a });
    }
    if (this.hooked && (this.phase === "wait" || this.phase === "reel")) {
      const len = this.shadowLen(this.hooked);
      const flip = this.phase === "reel" ? (Math.sin(time * 7) > 0 ? 1 : -1) : this.lure.x < this.landX ? 1 : -1;
      if (this.hookedRare) {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, this.lure.x, this.lure.y, len, FISH_RARITY[this.hooked.rarity].color, 0.35);
        ctx.globalCompositeOperation = "source-over";
      }
      drawFish(ctx, this.hooked, this.lure.x, this.lure.y, len, { shadow: true, flip, time: time * (this.phase === "reel" ? 2.4 : 1), alpha: clamp01(this.pt / 0.5 + (this.phase === "reel" ? 1 : 0)) });
    }
  }

  /** Vòng ngắm trên mặt nước khi đang lấy lực. */
  private paintLanding(ctx: Ctx, time: number) {
    if (this.phase !== "charge") return;
    const x = castX(this.power);
    const near = this.shadows.some((s) => Math.abs(s.x - x) <= SNAP);
    ctx.save();
    ctx.translate(x, BOB_Y);
    ctx.scale(1, 0.42);
    ctx.beginPath();
    ctx.arc(0, 0, 34 + Math.sin(time * 10) * 3, 0, TAU);
    ctx.lineWidth = 6;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = near ? K.goldLight : "#ffffff";
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -time * 40;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /** Bờ cỏ, cầu gỗ, xô cá, đèn lồng và chú mèo ngồi hóng. */
  private paintBank(ctx: Ctx, view: MiniView, time: number) {
    const bottom = Math.max(view.bottom, STAGE_H) + 4;
    const night = this.tier === 2;
    // bờ cỏ bên trái
    ctx.beginPath();
    ctx.moveTo(view.left - 4, 392);
    ctx.bezierCurveTo(70, 380, 150, 420, 176, 500);
    ctx.bezierCurveTo(196, 580, 150, 640, 190, bottom);
    ctx.lineTo(view.left - 4, bottom);
    ctx.closePath();
    ink(ctx, night ? "#3f7a6a" : this.tier === 1 ? "#8aa86a" : "#8fd67a", 4);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.ellipse(70, 440, 70, 22, -0.2, 0, TAU);
    ctx.fill();
    // lau sậy
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 19 + hash(i) * 8;
      const h = 70 + hash(i * 3) * 60;
      const sway = Math.sin(time * 1.4 + i) * 5;
      ctx.beginPath();
      ctx.moveTo(x, 430 + hash(i * 9) * 24);
      ctx.quadraticCurveTo(x + sway * 0.5, 430 - h * 0.5, x + sway, 430 - h);
      ctx.lineWidth = 4;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = night ? "#5f9a7a" : "#7cc576";
      ctx.stroke();
      if (i % 2 === 0) {
        roundRectPath(ctx, x + sway - 4, 430 - h - 4, 8, 22, 4);
        ink(ctx, "#8a5a3c", 2);
      }
    }
    // cầu gỗ
    const py = HERO_Y - 16;
    for (const x of [214, 322]) {
      roundRectPath(ctx, x - 8, py + 20, 16, bottom - py, 6);
      ink(ctx, "#7a5236", 3);
    }
    ctx.beginPath();
    ctx.moveTo(120, py);
    ctx.lineTo(352, py);
    ctx.lineTo(362, py + 38);
    ctx.lineTo(104, py + 38);
    ctx.closePath();
    ink(ctx, "#c99560", 4);
    ctx.strokeStyle = "rgba(74,43,41,0.45)";
    ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(120 + i * 39, py + 2);
      ctx.lineTo(112 + i * 42, py + 36);
      ctx.stroke();
    }
    roundRectPath(ctx, 104, py + 36, 258, 12, 4);
    ink(ctx, "#9a6a44", 3);
    // cột đèn lồng
    roundRectPath(ctx, 348, py - 104, 7, 112, 3);
    ink(ctx, "#7a5236", 3);
    ctx.beginPath();
    ctx.moveTo(351, py - 100);
    ctx.quadraticCurveTo(376, py - 112, 380, py - 88);
    ctx.lineWidth = 5;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    const glow = this.tier === 0 ? 0 : 0.5 + 0.12 * Math.sin(time * 5);
    if (glow > 0) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, 380, py - 72, 70, "#ffd98a", glow);
      ctx.globalCompositeOperation = "source-over";
    }
    roundRectPath(ctx, 370, py - 88, 20, 28, 6);
    ink(ctx, this.tier === 0 ? "#f3e2b8" : "#ffe58a", 3);
    // xô cá
    ctx.beginPath();
    ctx.moveTo(146, py - 4);
    ctx.lineTo(186, py - 4);
    ctx.lineTo(181, py + 26);
    ctx.lineTo(151, py + 26);
    ctx.closePath();
    ink(ctx, "#8fb6cc", 3);
    ellipsePath(ctx, 166, py - 4, 20, 6);
    ink(ctx, "#bfe8ff", 3);
    const n = this.catches.length;
    for (let i = 0; i < Math.min(n, 3); i++) {
      ctx.beginPath();
      ctx.moveTo(156 + i * 9, py - 6);
      ctx.lineTo(160 + i * 9, py - 22 - Math.abs(Math.sin(time * 6 + i)) * 4);
      ctx.lineTo(166 + i * 9, py - 6);
      ctx.closePath();
      ink(ctx, ["#8fbf7a", "#ff9d6a", "#b8a8ff"][i], 2.4);
    }
    this.paintCat(ctx, 212, py + 2, time);
  }

  private paintCat(ctx: Ctx, x: number, y: number, time: number) {
    const hop = this.catAnim > 0 ? Math.abs(Math.sin(this.catAnim * 9)) * 12 * Math.min(1, this.catAnim) : 0;
    const alert = this.biteT >= 0 || this.phase === "reel";
    ctx.save();
    ctx.translate(x, y - hop);
    // đuôi
    ctx.beginPath();
    ctx.moveTo(-14, -4);
    ctx.quadraticCurveTo(-34, -8, -30 + Math.sin(time * (alert ? 9 : 2.4)) * 6, -30);
    ctx.lineWidth = 9;
    ctx.strokeStyle = OUTLINE;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#f2a65a";
    ctx.stroke();
    ellipsePath(ctx, 0, -12, 16, 14);
    ink(ctx, "#f2a65a", 3);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(8 + s * 9 - 5, -36);
      ctx.lineTo(8 + s * 11, -50);
      ctx.lineTo(8 + s * 9 + 5, -36);
      ctx.closePath();
      ink(ctx, "#f2a65a", 3);
    }
    ellipsePath(ctx, 8, -30, 15, 12);
    ink(ctx, "#f7bd7a", 3);
    ctx.fillStyle = OUTLINE;
    const blink = Math.sin(time * 0.9) > 0.97;
    for (const ex of [3, 14]) {
      ctx.beginPath();
      if (blink) ctx.rect(ex - 2.4, -31, 4.8, 1.6);
      else ctx.ellipse(ex, -31, alert ? 2.8 : 2.2, alert ? 3.6 : 2.6, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#ff9d8a";
    ctx.beginPath();
    ctx.arc(9, -26, 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** Góc cần câu so với phương ngang (âm = chếch lên): ngả ra sau khi lấy lực, vụt tới khi quăng. */
  private rodAngle() {
    if (this.phase === "charge") return -1.85 - this.power * 0.55 + Math.sin(this.time * 22) * 0.015 * this.power;
    if (this.castAnim < 1) return lerp(-2.4, -0.42, ease.outBack(this.castAnim));
    if (this.phase === "reel") return -1.0 + Math.sin(this.time * 9) * 0.05;
    if (this.phase === "catch") return -1.3;
    return -0.62 + Math.sin(this.time * 1.6) * 0.03;
  }

  private paintHero(ctx: Ctx, time: number) {
    const lean = this.phase === "reel" ? Math.sin(time * 14) * 1.5 - 4 : 0;
    const win = this.phase === "catch" && this.pt > 0.6;
    drawHero(ctx, this.env, HERO_X + lean, HERO_Y - 16, {
      scale: 2, angle: 0.12, anim: win ? "victory" : "idle", u: win ? clamp01((this.pt - 0.6) / 0.8) : 0, time, probe: this.probe,
      face: this.phase === "reel" ? "focus" : this.phase === "lost" ? "hurt" : this.phase === "catch" ? "happy" : undefined,
    });
    // cần câu tự vẽ từ bàn tay: thuôn dần, cong xuống khi cá kéo
    const hx = this.probe.rx;
    const hy = this.probe.ry - 4;
    const ang = this.rodAngle();
    const len = 168;
    const bend = this.phase === "reel" ? 34 + Math.sin(time * 11) * 6 + (this.inside ? 0 : 10) : this.phase === "wait" && this.biteT >= 0 ? 22 : 4;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const cx = hx + dx * len * 0.62;
    const cy = hy + dy * len * 0.62;
    this.tip.x = hx + dx * len - dy * bend * 0.35;
    this.tip.y = hy + dy * len + bend;
    const bx = hx - dx * 16;
    const by = hy - dy * 16;
    ctx.lineCap = "round";
    const stroke = (w: number, col: string) => {
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(cx, cy, this.tip.x, this.tip.y);
      ctx.lineWidth = w;
      ctx.strokeStyle = col;
      ctx.stroke();
    };
    stroke(8, OUTLINE);
    stroke(4.2, this.rod.id === "moon" ? "#cfd8e6" : this.rod.id === "oak" ? "#a8703f" : "#d9a85a");
    // tay cầm và ống quấn dây
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(hx + dx * 20, hy + dy * 20);
    ctx.lineWidth = 11;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#7a5236";
    ctx.stroke();
    const rx = hx + dx * 30 - dy * 9;
    const ry = hy + dy * 30 + dx * 9;
    ctx.beginPath();
    ctx.arc(rx, ry, 8, 0, TAU);
    ink(ctx, "#e8e2d8", 3);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(this.phase === "reel" ? time * 14 : 0);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(-1.5, -7, 3, 14);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(this.tip.x, this.tip.y, 3.4, 0, TAU);
    ink(ctx, "#ffe58a", 2);
  }

  /** Vị trí phao theo pha hiện tại; null khi chưa quăng. */
  private bobber(): { x: number; y: number; sink: number } | null {
    if (this.phase === "fly") {
      const u = clamp01(this.pt / this.flyDur());
      return { x: lerp(this.tip.x, this.landX, u), y: lerp(this.tip.y, BOB_Y, u) - Math.sin(u * Math.PI) * (150 + this.power * 120), sink: 0 };
    }
    if (this.phase === "wait") {
      const bite = this.biteT >= 0;
      return { x: this.landX, y: BOB_Y + Math.sin(this.time * 2.6) * 2.5, sink: bite ? 1 : this.nibbleDip * 0.42 };
    }
    if (this.phase === "reel") return { x: this.lure.x, y: BOB_Y + 4, sink: 1 };
    return null;
  }

  private paintLineAndBobber(ctx: Ctx, time: number) {
    const b = this.bobber();
    if (!b) return;
    // dây câu: chùng khi chờ, căng khi giằng co
    const taut = this.phase === "reel";
    const by = b.y + b.sink * 13;
    const mx = (this.tip.x + b.x) / 2;
    const my = (this.tip.y + by) / 2 + (taut ? Math.sin(time * 30) * 3 : this.phase === "fly" ? -20 : 70);
    ctx.beginPath();
    ctx.moveTo(this.tip.x, this.tip.y);
    ctx.quadraticCurveTo(mx, my, b.x, by - 6);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.stroke();
    if (this.phase !== "fly") {
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 2.4;
      const r = 14 + ((time * 22) % 22);
      ctx.globalAlpha = 1 - ((time * 22) % 22) / 22;
      ctx.beginPath();
      ctx.ellipse(b.x, BOB_Y + 4, r, r * 0.36, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // phao hai màu; phần chìm bị nước che
    ctx.save();
    if (this.phase !== "fly") {
      ctx.beginPath();
      ctx.rect(b.x - 30, BOB_Y - 80, 60, 84);
      ctx.clip();
    }
    ctx.translate(b.x, by);
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, -8);
    ctx.lineWidth = 3;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ellipsePath(ctx, 0, 0, 9, 11);
    ink(ctx, "#ffffff", 3);
    ctx.save();
    ellipsePath(ctx, 0, 0, 9, 11);
    ctx.clip();
    ctx.fillStyle = "#ff6b6b";
    ctx.fillRect(-10, -12, 20, 12);
    ctx.restore();
    ctx.restore();
    if (this.phase === "wait" && this.biteT >= 0) {
      // dấu ! : vàng trong cửa sổ hoàn hảo, cam khi sắp lỡ
      const perfect = this.biteT <= this.cfg.perfect;
      const pop = ease.outBack(clamp01(this.biteT / 0.12));
      label(ctx, "!", b.x, BOB_Y - 74 - Math.sin(time * 26) * 3, { size: 70 * pop, color: perfect ? K.goldLight : "#ff9a4a", lw: 10 });
    }
  }

  /** Cá bay từ mặt nước về tay nhân vật khi vừa kéo lên. */
  private paintCatchFlight(ctx: Ctx, time: number) {
    if (this.phase !== "catch" || !this.hooked || this.pt > 0.62) return;
    const u = clamp01(this.pt / 0.62);
    const x = lerp(this.lure.x, HERO_X + 40, ease.outQuad(u));
    const y = lerp(BOB_Y, HERO_Y - 150, u) - Math.sin(u * Math.PI) * 190;
    drawFish(ctx, this.hooked, x, y, this.shadowLen(this.hooked) * 1.25, { time: time * 3, tilt: -1.2 + u * 5, flip: -1 });
  }

  /* --------------------------------- HUD ---------------------------------- */

  private paintUi(ctx: Ctx, view: MiniView, time: number) {
    hudTop(ctx, view, time, {
      score: this.score, right: this.streak > 1 ? `Chuỗi ×${Math.min(1.6, 1 + 0.15 * (this.streak - 1)).toFixed(2).replace(/0$/, "")}` : `${this.bait.name}`,
      rightSub: this.streak > 1 ? `${this.streak} con liên tiếp` : this.rod.name,
    });
    this.paintSlots(ctx, view);
    if (this.phase === "charge") this.paintPower(ctx);
    if (this.phase === "reel") this.paintGauge(ctx, time);
    if (this.phase === "catch" && this.card && this.pt > 0.55) this.paintCard(ctx, time);
    if (this.notice.t < 3.2) {
      const a = clamp01(this.notice.t / 0.25) * clamp01((3.2 - this.notice.t) / 0.4);
      ctx.globalAlpha = a;
      const w = 470;
      panel(ctx, STAGE_W / 2 - w / 2, 96, w, 44, { r: 22, fill: "#fff6d8", shadow: 4 });
      label(ctx, `✦ ${this.notice.text}`, STAGE_W / 2, 119, { size: 18, color: "#8a4b12", lw: 0 });
      ctx.globalAlpha = 1;
    }
    const y = Math.min(view.bottom, STAGE_H) - 34;
    if (this.phase === "aim") hints(ctx, STAGE_W / 2, y, [["Space", "Giữ để lấy lực, thả để quăng vào bóng cá"]]);
    else if (this.phase === "charge") hints(ctx, STAGE_W / 2, y, [["Thả", "Quăng cần"]]);
    else if (this.phase === "wait") hints(ctx, STAGE_W / 2, y, [["Space", this.biteT >= 0 ? "GIẬT NGAY!" : "Chờ phao chìm hẳn rồi mới giật"]]);
    else if (this.phase === "reel") hints(ctx, STAGE_W / 2, y, [["Giữ", "Nâng khung"], ["Thả", "Hạ khung"]]);
    if (this.phase === "end") banner(ctx, this.endText, clamp01(this.pt / 1.5), { sub: `${this.catches.length} con cá · ${this.score} điểm` });
  }

  /** Thanh 5 mồi ở giữa mép trên: mồi còn lại, cá đã bắt, mồi đã mất. */
  private paintSlots(ctx: Ctx, view: MiniView) {
    const T = Math.max(view.top, 0) + 14;
    const w = 58;
    const x0 = STAGE_W / 2 - (w * BAITS_PER_RUN) / 2;
    roundRectPath(ctx, x0 - 14, T, w * BAITS_PER_RUN + 28, 62, 18);
    ink(ctx, K.panel, 3);
    this.slots.forEach((s, i) => {
      const cx = x0 + w * i + w / 2;
      const cy = T + 31;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, TAU);
      ctx.fillStyle = s.state === "live" ? "rgba(255,229,138,0.35)" : "rgba(255,255,255,0.1)";
      ctx.fill();
      if (s.state === "fish") drawFish(ctx, s.fish, cx, cy, 38, { time: 0.3 });
      else if (s.state === "lost") label(ctx, "✕", cx, cy + 1, { size: 24, color: K.miss, lw: 4 });
      else {
        // con mồi nhỏ trên lưỡi câu
        ctx.globalAlpha = s.state === "live" ? 1 : 0.75;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy + 4);
        ctx.bezierCurveTo(cx - 6, cy - 8, cx + 2, cy + 10, cx + 9, cy - 5);
        ctx.lineWidth = 8;
        ctx.strokeStyle = OUTLINE;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.lineWidth = 4.4;
        ctx.strokeStyle = this.bait.id === "glow" ? "#9fe8ff" : this.bait.id === "fragrant" ? "#ffb07a" : "#f2a0a0";
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    });
  }

  private paintPower(ctx: Ctx) {
    const x = HERO_X - 140;
    const y = HERO_Y - 250;
    panel(ctx, x - 12, y - 34, 44, 232, { r: 14, shadow: 4 });
    label(ctx, "LỰC", x + 10, y - 18, { size: 13, color: OUTLINE, lw: 0 });
    meter(ctx, x, y, 20, 180, this.power, { vertical: true, color: this.power > 0.66 ? "#b07be6" : this.power > 0.33 ? "#62a8e8" : "#7cc576" });
    ctx.fillStyle = OUTLINE;
    for (const k of [1 / 3, 2 / 3]) ctx.fillRect(x - 3, y + 180 * (1 - k) - 1, 26, 2);
  }

  /** Thước giằng co: cột nước, khung xanh, cá và thanh tiến độ. */
  private paintGauge(ctx: Ctx, time: number) {
    const x = 60;
    const y = 150;
    const w = 66;
    const h = 400;
    const shake = this.thrashT >= 0 ? Math.sin(time * 60) * 4 : 0;
    ctx.save();
    ctx.translate(shake, 0);
    panel(ctx, x - 16, y - 46, w + 70, h + 68, { r: 22, shadow: 6 });
    label(ctx, "KÉO!", x + w / 2 + 19, y - 24, { size: 20, color: this.inside ? "#3f9a4a" : "#c0483a", lw: 0 });
    // cột nước
    roundRectPath(ctx, x, y, w, h, 16);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#9fdcf5");
    g.addColorStop(1, "#2f6fa8");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 16);
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 7; i++) {
      const by = y + h - ((time * (26 + i * 7) + i * 70) % (h + 20));
      ctx.beginPath();
      ctx.arc(x + 10 + hash(i * 2.3) * (w - 20), by, 2.5 + hash(i) * 3, 0, TAU);
      ctx.fill();
    }
    // khung xanh
    const fy = y + h * (1 - this.framePos - this.frameH);
    const fh = h * this.frameH;
    roundRectPath(ctx, x + 5, fy, w - 10, fh, 12);
    ctx.fillStyle = this.inside ? "rgba(140,235,140,0.62)" : "rgba(255,150,130,0.45)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = this.inside ? "#ffffff" : "#ffd0c8";
    ctx.stroke();
    // cá
    const cy = y + h * (1 - this.fishPos);
    ctx.globalAlpha = 0.18 + 0.82 * this.fishVisible;
    ctx.save();
    ctx.translate(x + w / 2 + Math.sin(time * 16) * 2, cy);
    ctx.rotate(Math.sin(time * 13) * 0.22);
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-25, -10);
    ctx.lineTo(-25, 10);
    ctx.closePath();
    ink(ctx, "#fff6e0", 3);
    ellipsePath(ctx, 0, 0, 17, 11);
    ink(ctx, "#fff6e0", 3);
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(8, -3, 2.4, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.restore();
    roundRectPath(ctx, x, y, w, h, 16);
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    // tiến độ
    const pc = this.progress > 0.66 ? K.green : this.progress > 0.3 ? K.gold : K.red;
    meter(ctx, x + w + 14, y, 18, h, this.progress, { vertical: true, color: pc });
    if (this.thrashT >= 0) label(ctx, "!", x + w / 2, y - 62, { size: 40, color: K.red, lw: 7 });
    if (this.hookPerfect && this.outT <= 0.5) sparkle(ctx, x + w + 23, y - 16, 9 * pulse(time, 6, 0.7, 1), K.perfect, time);
    ctx.restore();
  }

  private paintCard(ctx: Ctx, time: number) {
    const c = this.card!;
    const f = this.hooked!;
    const rar = FISH_RARITY[f.rarity];
    const u = ease.outBack(clamp01((this.pt - 0.55) / 0.3));
    const w = 500;
    const h = 196;
    ctx.save();
    ctx.translate(STAGE_W / 2, 250);
    ctx.scale(0.6 + 0.4 * u, 0.6 + 0.4 * u);
    ctx.globalAlpha = clamp01((this.pt - 0.55) / 0.15);
    if (rar.order >= 2) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, 0, 0, 330, rar.color, 0.3 + 0.08 * Math.sin(time * 4));
      ctx.globalCompositeOperation = "source-over";
    }
    panel(ctx, -w / 2, -h / 2, w, h, { r: 26, shadow: 8 });
    // ô tranh cá
    roundRectPath(ctx, -w / 2 + 18, -h / 2 + 18, 170, h - 36, 18);
    ink(ctx, "#dff3fb", 3);
    drawFish(ctx, f, -w / 2 + 103, 0 + Math.sin(time * 3) * 4, 132, { time, tilt: Math.sin(time * 2) * 0.08 });
    const tx = -w / 2 + 208;
    label(ctx, f.name, tx, -58, { size: 27, align: "left", color: OUTLINE, lw: 0 });
    const cw = 30 + rar.name.length * 11;
    roundRectPath(ctx, tx, -36, cw, 28, 14);
    ink(ctx, rar.color, 2.6);
    label(ctx, rar.name, tx + cw / 2, -21, { size: 15, color: OUTLINE, lw: 0 });
    label(ctx, `${c.size} cm`, tx + cw + 14, -21, { size: 18, align: "left", color: "#7a5a4a", lw: 0, weight: 700 });
    label(ctx, `+${c.points} điểm`, tx, 22, { size: 30, align: "left", color: "#c8861a", lw: 0 });
    if (c.perfect) {
      roundRectPath(ctx, tx, 46, 212, 32, 16);
      ink(ctx, K.goldLight, 3);
      label(ctx, "★ BẮT HOÀN HẢO", tx + 106, 63, { size: 16, color: "#8a4b12", lw: 0 });
    }
    if (this.cardNew) {
      ctx.save();
      ctx.translate(w / 2 - 44, -h / 2 + 12);
      ctx.rotate(0.22);
      roundRectPath(ctx, -44, -18, 88, 36, 12);
      ink(ctx, "#ff6b6b", 3);
      label(ctx, "MỚI!", 0, 1, { size: 20 });
      ctx.restore();
    }
    ctx.restore();
  }
}

export const create: MiniFactory = (env) => new FishingGame(env);
