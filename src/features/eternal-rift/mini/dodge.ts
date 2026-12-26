/**
 * Đấu Trường Né Tránh (Group B): tám đợt đạn và bẫy, không có vũ khí.
 *
 * Mọi logic chạy trên mặt sàn tính bằng "đơn vị sàn" (tâm đấu trường là gốc toạ
 * độ, trục y chưa nén); khi vẽ mới nén trục y theo KY để ra góc nhìn 3/4. Mỗi
 * nguy hiểm có một pha báo trước (`warn`) rồi mới gây sát thương, và hàm
 * `threat()` trả lời "đứng ở đây sau t giây có trúng đòn không" cho cả va chạm
 * thật lẫn bot kiểm thử.
 *
 * Điểm: 10 mỗi giây sống trong đợt, 100 mỗi đợt vượt qua, +75 nếu đợt đó không
 * trúng đòn, +25 mỗi lần Né Hoàn Hảo, +150 mỗi tim còn lại khi hoàn thành.
 */

import { angleDiff, clamp, clamp01, ease, TAU } from "../core/math";
import { alpha, type Ctx, drawGlow, ellipsePath, ink, OUTLINE, roundRectPath, sparkle, starPath } from "../render/draw";
import {
  banner, darkPanel, drawHero, drawRockShape, hash, hints, hudTop, K, label, meter, MiniFx, paintClouds, paintGround, paintSky, paintVignette,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

/* ------------------------------ hằng số sân ------------------------------ */

const CX = 640;
const CY = 424;
const KY = 0.64;
/** Nửa bề ngang / nửa bề dọc của sàn và bán kính bo góc (đơn vị sàn). */
export const AW = 420;
export const AH = 240;
const CR = 90;
const PR = 13;
/** Bán kính trúng đòn của người chơi (nhỏ hơn thân một chút cho dễ chịu). */
const HIT_R = 10;
const GRAZE = 16;
const SPEED = 255;
const DASH_SPEED = 760;
const DASH_T = 0.2;
const DASH_INV = 0.25;
const DASH_CD = 1.1;
export const WAVES = 8;
export const WAVE_T = 9.5;
const BREAK_T = 1.5;
const TCOLS = 6;
const TROWS = 4;
const TW = (AW * 2) / TCOLS;
const TH = (AH * 2) / TROWS;
const TILE_DOWN = 0.9;
const BLAST_LINGER = 0.12;
const BEAM_W = 18;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const WAVE_NAMES = ["", "Tháp Pháo", "Gỗ Lăn", "Mưa Thiên Thạch", "Hoa Đạn", "Tia Quét và Mìn", "Vòng Sóng", "Sàn Sập và Cầu Gai", "Đại Hỗn Loạn"];

/** Độ khó: tốc độ đạn, mật độ, hệ số thời gian báo trước, nửa góc khe an toàn của vòng sóng. */
const TIERS = [
  { speed: 0.74, density: 0.62, warn: 1.3, gap: 0.72 },
  { speed: 1, density: 1, warn: 0.9, gap: 0.5 },
  { speed: 1.16, density: 1.22, warn: 0.72, gap: 0.42 },
];

const sx = (x: number) => CX + x;
const sy = (y: number) => CY + y * KY;

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Đang ở trong tầm "sượt". */
  near: boolean;
  /** Đã tính Né Hoàn Hảo. */
  scored: boolean;
  life: number;
  hue: number;
}

interface Turret {
  x: number;
  y: number;
  aim: number;
  /** Thời gian nạp còn lại; < 0 là đang nghỉ. */
  charge: number;
  warn: number;
  flash: number;
}

interface Blast {
  kind: "meteor" | "mine";
  x: number;
  y: number;
  r: number;
  t: number;
  warn: number;
  seed: number;
}

interface Roller {
  kind: "log" | "ball";
  lane: number;
  y: number;
  /** Nửa bề dọc va chạm và nửa bề dọc của làn (để vẽ). */
  half: number;
  vis: number;
  hw: number;
  dir: number;
  speed: number;
  t: number;
  warn: number;
  side: number;
  passed: boolean;
  started: boolean;
}

interface Beam {
  ang: number;
  omega: number;
  t: number;
  warn: number;
  dur: number;
  arms: number;
  last: number[];
  cd: number;
}

interface RingWave {
  r0: number;
  v: number;
  gap: number;
  gapHalf: number;
  spin: number;
  t: number;
  warn: number;
  thick: number;
  side: number;
  passed: boolean;
}

interface Burst {
  x: number;
  y: number;
  t: number;
  warn: number;
  n: number;
  phase: number;
  rings: number;
  fired: number;
}

export class DodgeGame implements MiniGame {
  done = false;
  score = 0;
  hearts = 3;
  /** Số tim ban đầu: độ Dễ có thêm một tim cho người mới. */
  heartsMax = 3;
  /** Đợt hiện tại 1..8 (0 = chưa bắt đầu). */
  wave = 0;
  cleared = 0;
  perfects = 0;
  hitsTaken = 0;
  flawless = 0;
  alive = 0;
  px = 0;
  py = 70;
  phase: "break" | "wave" | "end" = "break";
  waveT = 0;
  dashCd = 0;
  /** Thời gian bất tử còn lại sau khi trúng đòn / khi lướt. */
  inv = 0;
  dashInv = 0;
  bullets: Bullet[] = [];
  private turrets: Turret[] = [];
  private blasts: Blast[] = [];
  private rollers: Roller[] = [];
  private beams: Beam[] = [];
  private rings: RingWave[] = [];
  private bursts: Burst[] = [];
  private tileWarn: number[] = new Array(TCOLS * TROWS).fill(0);
  private tileDown: number[] = new Array(TCOLS * TROWS).fill(0);
  private em = [0, 0, 0];
  private count = 0;
  private vx = 0;
  private vy = 0;
  private kx = 0;
  private ky = 0;
  private face = Math.PI / 2;
  private moving = false;
  private dashT = 0;
  private dashDx = 0;
  private dashDy = 0;
  private hitT = 9;
  private stepT = 0;
  private ghosts: { x: number; y: number; t: number; face: number }[] = [];
  private scorch: { x: number; y: number; r: number; t: number }[] = [];
  private phaseT = 0;
  private breakLen = 1.6;
  private waveHit = false;
  private streak = 0;
  private grazeTextT = 9;
  private cheer = 0;
  private endT = 0;
  private won = false;
  private bannerT = 0;
  private bannerText = "ĐỢT 1";
  private bannerSub = WAVE_NAMES[1];
  private fx = new MiniFx();
  private cfg: (typeof TIERS)[number];
  private tier: number;

  constructor(private env: MiniEnv) {
    this.tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[this.tier];
    this.heartsMax = this.tier === 0 ? 4 : 3;
    this.hearts = this.heartsMax;
    for (const [x, y] of [[-210, -AH - 26], [210, -AH - 26], [-AW - 26, 0], [AW + 26, 0], [-210, AH + 26], [210, AH + 26]]) {
      this.turrets.push({ x, y, aim: Math.atan2(-y, -x), charge: -1, warn: 1, flash: 0 });
    }
  }

  /** Thời gian báo trước thực tế: không bao giờ dưới 0,45 giây. */
  private W(base: number) {
    return Math.max(0.45, base * this.cfg.warn);
  }

  get vulnerable() {
    return this.inv <= 0 && this.dashInv <= 0;
  }

  /** Lượt chơi đã kết thúc (thắng hoặc gục). Dùng getter vì `hurt()` có thể đổi pha giữa chừng. */
  private get over() {
    return this.phase === "end";
  }

  get dashReady() {
    return this.dashCd <= 0 && this.dashT <= 0;
  }

  /* -------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.bannerT += dt;
    this.grazeTextT += dt;
    this.hitT += dt;
    this.cheer = Math.max(0, this.cheer - dt);
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      this.ghosts[i].t += dt;
      if (this.ghosts[i].t > 0.28) this.ghosts.splice(i, 1);
    }
    for (let i = this.scorch.length - 1; i >= 0; i--) {
      this.scorch[i].t += dt;
      if (this.scorch[i].t > 1.4) this.scorch.splice(i, 1);
    }
    if (this.phase === "end") {
      this.endT -= dt;
      if (this.endT <= 0) this.done = true;
      return;
    }
    this.movePlayer(dt, inp);
    if (this.phase === "break") {
      this.phaseT += dt;
      this.stepHazards(dt);
      if (this.phaseT >= this.breakLen) this.startWave();
      return;
    }
    this.waveT += dt;
    this.alive += dt;
    this.score += 10 * dt;
    this.emit(dt);
    this.stepHazards(dt);
    if (this.phase === "wave" && this.waveT >= WAVE_T) this.endWave();
  }

  private movePlayer(dt: number, inp: MiniInput) {
    this.inv = Math.max(0, this.inv - dt);
    this.dashInv = Math.max(0, this.dashInv - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    let mx = inp.moveX;
    let my = inp.moveY;
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    this.moving = m > 0.1;
    if (this.moving && this.dashT <= 0) this.face = Math.atan2(my, mx);
    if (inp.actionP && this.dashReady) {
      // lướt theo hướng đang đi, hoặc hướng nhìn nếu đang đứng yên
      this.dashDx = this.moving ? mx : Math.cos(this.face);
      this.dashDy = this.moving ? my : Math.sin(this.face);
      const l = Math.hypot(this.dashDx, this.dashDy) || 1;
      this.dashDx /= l;
      this.dashDy /= l;
      this.face = Math.atan2(this.dashDy, this.dashDx);
      this.dashT = DASH_T;
      this.dashInv = DASH_INV;
      this.dashCd = DASH_CD;
      this.env.sfx("dash", 0.6);
      this.fx.burst(sx(this.px), sy(this.py) - 6, { n: 7, kind: "smoke", color: "#e8d6b0", speed: 150, angle: Math.atan2(-this.dashDy * KY, -this.dashDx), spread: 1.2, gravity: -20, r: 8, life: 0.4 });
    }
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = this.dashDx * DASH_SPEED;
      this.vy = this.dashDy * DASH_SPEED;
      const lastGhost = this.ghosts[this.ghosts.length - 1];
      if (!lastGhost || lastGhost.t > 0.035) this.ghosts.push({ x: this.px, y: this.py, t: 0, face: this.face });
    } else {
      this.vx = mx * SPEED;
      this.vy = my * SPEED;
    }
    this.px += (this.vx + this.kx) * dt;
    this.py += (this.vy + this.ky) * dt;
    const kd = Math.exp(-9 * dt);
    this.kx *= kd;
    this.ky *= kd;
    [this.px, this.py] = clampArena(this.px, this.py);
    // bụi dưới chân khi chạy
    if (this.moving && this.dashT <= 0) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.16;
        this.fx.burst(sx(this.px), sy(this.py), { n: 1, kind: "smoke", color: "#e8d6b0", speed: 40, gravity: -30, r: 6, life: 0.35 });
      }
    }
  }

  private startWave() {
    this.wave += 1;
    this.phase = "wave";
    this.waveT = 0;
    this.waveHit = false;
    this.count = 0;
    this.em = [0.5, 1.4, 2.2];
    this.env.sfx("waveStart", 0.6);
  }

  private endWave() {
    this.cleared = this.wave;
    this.clearHazards();
    this.score += 100;
    const x = sx(this.px);
    const y = sy(this.py);
    this.fx.text(x, y - 96, "+100", K.cream, 28);
    if (!this.waveHit) {
      this.flawless += 1;
      this.score += 75;
      this.fx.text(x, y - 128, "ĐỢT HOÀN HẢO +75", K.goldLight, 24, 1.1);
      this.fx.burst(x, y - 40, { n: 12, kind: "star", color: [K.goldLight, "#ffffff"], speed: 260, gravity: 240, r: 8, life: 0.8 });
    }
    this.cheer = 1.4;
    if (this.wave >= WAVES) {
      this.win();
      return;
    }
    this.env.sfx("waveClear", 0.7);
    this.phase = "break";
    this.phaseT = 0;
    this.breakLen = BREAK_T;
    this.bannerT = 0;
    this.bannerText = `ĐỢT ${this.wave + 1}`;
    this.bannerSub = WAVE_NAMES[this.wave + 1];
  }

  private win() {
    this.won = true;
    this.phase = "end";
    this.endT = 1.9;
    const bonus = this.hearts * 150;
    this.score += bonus;
    this.bannerT = 0;
    this.bannerText = "HOÀN THÀNH!";
    this.bannerSub = `Thưởng ${this.hearts} tim: +${bonus}`;
    this.env.sfx("fanfare", 0.8);
    this.cheer = 3;
    for (let i = 0; i < 5; i++) {
      this.fx.burst(240 + i * 200, 250, { n: 14, kind: "chip", color: [K.red, K.gold, K.blue, K.green, K.violet], speed: 420, angle: -Math.PI / 2, spread: 1.6, gravity: 500, r: 7, life: 1.4 });
    }
  }

  private die() {
    this.phase = "end";
    this.endT = 1.7;
    this.clearHazards();
    this.bannerT = 0;
    this.bannerText = "GỤC NGÃ!";
    this.bannerSub = `Vượt ${this.cleared}/${WAVES} đợt`;
    this.env.sfx("death", 0.8);
  }

  private clearHazards() {
    for (const b of this.bullets) this.fx.burst(sx(b.x), sy(b.y) - 14, { n: 3, kind: "spark", color: ["#ffd9a8", "#ffffff"], speed: 90, gravity: 0, r: 6, life: 0.35 });
    this.bullets.length = 0;
    this.blasts.length = 0;
    this.rollers.length = 0;
    this.beams.length = 0;
    this.rings.length = 0;
    this.bursts.length = 0;
    this.tileWarn.fill(0);
    this.tileDown.fill(0);
    for (const tu of this.turrets) tu.charge = -1;
  }

  /** Trúng đòn. Trả false nếu đang bất tử. */
  private hurt(fromX: number, fromY: number) {
    if (!this.vulnerable || this.phase === "end") return false;
    this.hearts -= 1;
    this.hitsTaken += 1;
    this.waveHit = true;
    this.streak = 0;
    this.inv = 1;
    this.hitT = 0;
    const a = Math.atan2(this.py - fromY, this.px - fromX);
    const far = Math.hypot(this.py - fromY, this.px - fromX) > 1;
    this.kx = far ? Math.cos(a) * 260 : 0;
    this.ky = far ? Math.sin(a) * 260 : 0;
    this.env.sfx("hurt", 0.9);
    this.fx.shake(13, 0.35);
    this.fx.flash("#ff5a5a", 0.28);
    this.fx.text(sx(this.px), sy(this.py) - 96, "−1 TIM", K.red, 26);
    this.fx.burst(sx(this.px), sy(this.py) - 40, { n: 12, kind: "star", color: ["#ff6b6b", "#ffffff"], speed: 280, gravity: 300, r: 7, life: 0.6 });
    if (this.hearts <= 0) this.die();
    return true;
  }

  private perfect() {
    this.perfects += 1;
    this.streak += 1;
    this.score += 25;
    this.cheer = Math.max(this.cheer, 0.7);
    const x = sx(this.px);
    const y = sy(this.py);
    this.env.note(SCALE[Math.min(SCALE.length - 1, this.streak - 1)] - 3, 0.1, 0.09);
    this.fx.burst(x, y - 34, { n: 6, kind: "spark", color: [K.perfect, "#ffffff"], speed: 200, gravity: 80, r: 7, life: 0.45 });
    this.fx.ring(x, y - 30, K.perfect, 14, 46, 0.25, 3);
    if (this.grazeTextT > 0.3) {
      this.grazeTextT = 0;
      this.fx.text(x, y - 92, "NÉ HOÀN HẢO +25", K.perfect, 22, 0.8);
    }
  }

  /* ------------------------------ kịch bản đợt ----------------------------- */

  private emit(dt: number) {
    const t = this.waveT;
    const open = t < WAVE_T - 1.4;
    const every = (i: number, gap: number, fn: () => void) => {
      this.em[i] -= dt;
      if (this.em[i] <= 0) {
        this.em[i] = gap / this.cfg.density;
        if (open) fn();
      }
    };
    switch (this.wave) {
      case 1:
        // đợt làm quen: ở Dễ chỉ một tháp bắn mỗi lần
        every(0, 1.15, () => this.chargeTurrets(t > 5 && this.tier >= 1 ? 2 : 1));
        break;
      case 2:
        every(0, 3, () => this.rollLogs());
        break;
      case 3:
        every(0, 0.5, () => this.dropMeteor(this.count++ % 2 === 0));
        break;
      case 4:
        every(0, 1.7, () => this.plantBurst(this.tier >= 1 ? 2 : 1));
        if (t > 4) every(1, 2, () => this.chargeTurrets(1));
        break;
      case 5:
        if (!this.beams.length && t < 1) this.startBeam(1, WAVE_T - 2, 1);
        every(1, 1.6, () => this.dropMine());
        break;
      case 6:
        every(0, 3.1, () => this.startRing());
        if (t > 1.5) every(1, 2.4, () => this.chargeTurrets(1));
        break;
      case 7:
        every(0, 2.7, () => this.crackTiles());
        every(1, 1.5, () => this.rollBall());
        break;
      default:
        if (!this.beams.length && t < 1) this.startBeam(this.tier >= 1 ? 2 : 1, WAVE_T - 2, 0.7);
        every(1, 1, () => this.dropMeteor(this.count++ % 2 === 0));
        every(2, 2.8, () => this.plantBurst(2));
    }
  }

  private chargeTurrets(n: number) {
    const rng = this.env.rng;
    const idle = this.turrets.filter((tu) => tu.charge < 0);
    for (let i = 0; i < n && idle.length; i++) {
      const tu = idle.splice(rng.int(0, idle.length - 1), 1)[0];
      tu.warn = this.W(0.7);
      tu.charge = tu.warn;
    }
    this.env.sfx("telegraph", 0.4);
  }

  private fire(tu: Turret) {
    const a = Math.atan2(this.py - tu.y, this.px - tu.x);
    const sp = (this.wave === 1 ? 260 : 300) * this.cfg.speed;
    const three = this.wave >= 6 || (this.tier === 2 && this.wave >= 4);
    for (const off of three ? [-0.22, 0, 0.22] : [0]) {
      this.bullets.push({ x: tu.x + Math.cos(a) * 30, y: tu.y + Math.sin(a) * 30, vx: Math.cos(a + off) * sp, vy: Math.sin(a + off) * sp, r: 9, near: false, scored: false, life: 6, hue: 0 });
    }
    tu.flash = 1;
    tu.aim = a;
    this.env.sfx("shoot", 0.5);
  }

  private rollLogs() {
    const rng = this.env.rng;
    const dir = this.count++ % 2 === 0 ? 1 : -1;
    const lanes = rng.shuffle([0, 1, 2, 3]).slice(0, this.waveT > 4 ? 3 : 2);
    const warn = this.W(0.9);
    for (const ln of lanes) {
      this.rollers.push({ kind: "log", lane: ln, y: -AH + 60 + ln * 120, half: 54, vis: 60, hw: 24, dir, speed: 520 * this.cfg.speed, t: 0, warn, side: 0, passed: false, started: false });
    }
    this.env.sfx("telegraph", 0.5);
  }

  private rollBall() {
    const rng = this.env.rng;
    const ln = rng.chance(0.5) ? clamp(Math.floor((this.py + AH) / 60), 0, 7) : rng.int(0, 7);
    this.rollers.push({ kind: "ball", lane: ln, y: -AH + 30 + ln * 60, half: 26, vis: 30, hw: 24, dir: rng.chance(0.5) ? 1 : -1, speed: 430 * this.cfg.speed, t: 0, warn: this.W(0.8), side: 0, passed: false, started: false });
    this.env.sfx("telegraph", 0.35);
  }

  private dropMeteor(targeted: boolean) {
    const rng = this.env.rng;
    let x: number;
    let y: number;
    if (targeted) {
      const a = rng.range(0, TAU);
      const d = rng.range(0, 50);
      x = this.px + this.vx * 0.35 + Math.cos(a) * d;
      y = this.py + this.vy * 0.35 + Math.sin(a) * d;
    } else {
      x = rng.range(-AW + 50, AW - 50);
      y = rng.range(-AH + 50, AH - 50);
    }
    this.blasts.push({ kind: "meteor", x: clamp(x, -AW + 30, AW - 30), y: clamp(y, -AH + 30, AH - 30), r: 62, t: 0, warn: this.W(0.95), seed: rng.next() * 100 });
    this.env.sfx("telegraph", 0.22);
  }

  private dropMine() {
    const rng = this.env.rng;
    const a = rng.range(0, TAU);
    const d = rng.range(0, 110);
    this.blasts.push({
      kind: "mine", x: clamp(this.px + Math.cos(a) * d, -AW + 30, AW - 30), y: clamp(this.py + Math.sin(a) * d, -AH + 30, AH - 30),
      r: 74, t: 0, warn: Math.max(0.9, this.W(1.3)), seed: rng.next() * 100,
    });
    this.env.sfx("spawn", 0.4);
  }

  private plantBurst(rings: number) {
    const rng = this.env.rng;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 8; i++) {
      x = rng.range(-AW + 90, AW - 90);
      y = rng.range(-AH + 70, AH - 70);
      if (Math.hypot(x - this.px, y - this.py) > 170) break;
    }
    this.bursts.push({ x, y, t: 0, warn: this.W(0.85), n: Math.round(10 * this.cfg.density), phase: rng.range(0, TAU), rings, fired: 0 });
    this.env.sfx("telegraph", 0.4);
  }

  private startBeam(arms: number, dur: number, mul: number) {
    const rng = this.env.rng;
    const pa = Math.atan2(this.py, this.px);
    this.beams.push({
      ang: pa + Math.PI / arms + rng.range(-0.4, 0.4), omega: (rng.chance(0.5) ? 1 : -1) * 1.05 * this.cfg.speed * mul,
      t: 0, warn: this.W(1), dur, arms, last: [], cd: 0,
    });
    this.env.sfx("telegraph", 0.6);
  }

  private startRing() {
    const rng = this.env.rng;
    const closing = this.count++ % 2 === 0;
    const pa = Math.atan2(this.py, this.px);
    this.rings.push({
      r0: closing ? 520 : 0, v: (closing ? -1 : 1) * 165 * this.cfg.speed,
      gap: pa + (rng.chance(0.5) ? 1 : -1) * rng.range(0.9, 2.2), gapHalf: this.cfg.gap,
      spin: this.tier === 2 ? (rng.chance(0.5) ? 0.2 : -0.2) : 0, t: 0, warn: this.W(0.95), thick: 20, side: 0, passed: false,
    });
    this.env.sfx("telegraph", 0.5);
  }

  private crackTiles() {
    const rng = this.env.rng;
    const warn = this.W(1);
    const kind = this.count++ % 4;
    const set = (i: number, j: number) => {
      const k = j * TCOLS + i;
      if (this.tileDown[k] <= 0) this.tileWarn[k] = warn;
    };
    if (kind === 0 || kind === 1) {
      // bàn cờ, lần lượt hai màu
      for (let j = 0; j < TROWS; j++) for (let i = 0; i < TCOLS; i++) if ((i + j) % 2 === kind) set(i, j);
    } else if (kind === 2) {
      // chỉ chừa một khối 2×2 gần người chơi
      const pi = clamp(Math.floor((this.px + AW) / TW), 0, TCOLS - 1);
      const pj = clamp(Math.floor((this.py + AH) / TH), 0, TROWS - 1);
      const bi = clamp(pi + rng.int(-2, 1), 0, TCOLS - 2);
      const bj = clamp(pj + rng.int(-1, 0), 0, TROWS - 2);
      for (let j = 0; j < TROWS; j++) for (let i = 0; i < TCOLS; i++) if (i < bi || i > bi + 1 || j < bj || j > bj + 1) set(i, j);
    } else {
      // sập một nửa sân
      const left = rng.chance(0.5);
      for (let j = 0; j < TROWS; j++) for (let i = 0; i < TCOLS; i++) if (left ? i < TCOLS / 2 : i >= TCOLS / 2) set(i, j);
    }
    this.env.sfx("telegraph", 0.5);
  }

  /* ------------------------------- nguy hiểm ------------------------------ */

  private rollerX(r: Roller, ahead: number) {
    const d = r.speed * Math.max(0, r.t + ahead - r.warn);
    return r.dir > 0 ? -AW - 70 + d : AW + 70 - d;
  }

  private ringR(rg: RingWave, ahead: number) {
    return rg.r0 + rg.v * Math.max(0, rg.t + ahead - rg.warn);
  }

  /** Bẫy (không tính đạn) có chạm người đứng ở (x, y) sau `ahead` giây không. */
  private trapAt(x: number, y: number, ahead: number, pad: number): boolean {
    for (const bl of this.blasts) {
      const tt = bl.t + ahead;
      if (tt >= bl.warn && tt < bl.warn + BLAST_LINGER + pad * 0.004 && Math.hypot(x - bl.x, y - bl.y) < bl.r + pad) return true;
    }
    for (const r of this.rollers) {
      if (r.t + ahead < r.warn) continue;
      if (Math.abs(y - r.y) < r.half + pad && Math.abs(x - this.rollerX(r, ahead)) < r.hw + HIT_R * 0.6 + pad) return true;
    }
    for (const b of this.beams) {
      const tt = b.t + ahead;
      if (tt < b.warn || tt >= b.warn + b.dur) continue;
      const ang = b.ang + b.omega * (tt - b.warn);
      for (let k = 0; k < b.arms; k++) {
        const a = ang + (k * TAU) / b.arms;
        const c = Math.cos(a);
        const s = Math.sin(a);
        if (x * c + y * s > -4 && Math.abs(-x * s + y * c) < BEAM_W / 2 + HIT_R * 0.6 + pad) return true;
      }
    }
    for (const rg of this.rings) {
      const tt = rg.t + ahead;
      if (tt < rg.warn) continue;
      const rr = this.ringR(rg, ahead);
      if (rr <= 0 || rr > 560) continue;
      const d = Math.hypot(x, y);
      if (d < 14 || Math.abs(d - rr) >= rg.thick / 2 + HIT_R * 0.6 + pad) continue;
      const ga = rg.gap + rg.spin * (tt - rg.warn);
      if (Math.abs(angleDiff(ga, Math.atan2(y, x))) > rg.gapHalf - pad / Math.max(d, 30)) return true;
    }
    const ti = tileIndex(x, y);
    if (this.tileDown[ti] > ahead) return true;
    const w = this.tileWarn[ti];
    if (w > 0 && ahead >= w && ahead < w + TILE_DOWN) return true;
    return false;
  }

  /**
   * Đứng ở (x, y) sau `ahead` giây có trúng đòn không (bỏ qua bất tử). `pad` nới
   * rộng vùng nguy hiểm để bot giữ khoảng cách an toàn.
   */
  threat(x: number, y: number, ahead = 0, pad = 0): boolean {
    for (const b of this.bullets) {
      if (Math.hypot(x - (b.x + b.vx * ahead), y - (b.y + b.vy * ahead)) < b.r + HIT_R + pad) return true;
    }
    return this.trapAt(x, y, ahead, pad);
  }

  private stepHazards(dt: number) {
    const fx = this.fx;
    const px = this.px;
    const py = this.py;

    // tháp pháo: ngắm theo người chơi trong lúc nạp, hết nạp thì bắn
    for (const tu of this.turrets) {
      tu.flash = Math.max(0, tu.flash - dt * 3);
      if (tu.charge >= 0) {
        tu.aim = Math.atan2(py - tu.y, px - tu.x);
        tu.charge -= dt;
        if (tu.charge < 0) this.fire(tu);
      }
    }

    // chùm toả tròn
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const bu = this.bursts[i];
      bu.t += dt;
      while (bu.fired < bu.rings && bu.t >= bu.warn + bu.fired * 0.42) {
        const sp = 185 * this.cfg.speed;
        for (let k = 0; k < bu.n; k++) {
          const a = bu.phase + ((k + bu.fired * 0.5) / bu.n) * TAU;
          this.bullets.push({ x: bu.x + Math.cos(a) * 14, y: bu.y + Math.sin(a) * 14, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 8, near: false, scored: false, life: 7, hue: 1 });
        }
        bu.fired += 1;
        this.env.sfx("zap", 0.5);
        fx.ring(sx(bu.x), sy(bu.y) - 20, "#d9b3ff", 10, 70, 0.3, 5);
      }
      if (bu.fired >= bu.rings && bu.t > bu.warn + bu.rings * 0.42 + 0.3) this.bursts.splice(i, 1);
    }

    // đạn
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      const d = Math.hypot(b.x - px, b.y - py);
      if (d < b.r + HIT_R && this.hurt(b.x, b.y)) {
        fx.burst(sx(b.x), sy(b.y) - 14, { n: 5, kind: "spark", color: ["#ffd9a8", "#ffffff"], speed: 140, gravity: 0, r: 6, life: 0.3 });
        if (this.over) return;
        this.bullets.splice(i, 1);
        continue;
      }
      if (d < b.r + PR + GRAZE) {
        if (this.inv <= 0) b.near = true;
      } else if (b.near) {
        b.near = false;
        if (!b.scored && this.inv <= 0 && !this.over) {
          b.scored = true;
          this.perfect();
        }
      }
      if (b.life <= 0 || Math.abs(b.x) > AW + 34 || Math.abs(b.y) > AH + 34) {
        fx.burst(sx(b.x), sy(b.y) - 14, { n: 2, kind: "dot", color: "#ffd9a8", speed: 60, gravity: 0, r: 4, life: 0.25 });
        this.bullets.splice(i, 1);
      }
    }
    if (this.over) return;

    // thiên thạch và mìn
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const bl = this.blasts[i];
      const before = bl.t < bl.warn;
      bl.t += dt;
      if (before && bl.t >= bl.warn) {
        const x = sx(bl.x);
        const y = sy(bl.y);
        this.env.sfx("explode", bl.kind === "mine" ? 0.6 : 0.5);
        fx.shake(bl.kind === "mine" ? 7 : 5, 0.2);
        fx.ring(x, y, "#ffb347", 14, bl.r * 1.05, 0.3, 8);
        fx.burst(x, y - 10, { n: 14, kind: "chip", color: bl.kind === "mine" ? ["#5a4a5a", "#ff8a5a"] : ["#b08e7a", "#ff8a5a", "#ffd34d"], speed: 380, angle: -Math.PI / 2, spread: 2.6, gravity: 900, r: 7, life: 0.6 });
        fx.burst(x, y - 10, { n: 8, kind: "smoke", color: "#d9c0a0", speed: 160, gravity: -60, r: 14, life: 0.6 });
        this.scorch.push({ x: bl.x, y: bl.y, r: bl.r, t: 0 });
        const d = Math.hypot(px - bl.x, py - bl.y);
        // sượt mép vụ nổ, hoặc lướt xuyên qua nó
        if (this.inv <= 0 && ((d >= bl.r && d < bl.r + 36) || (d < bl.r && this.dashInv > 0))) this.perfect();
      }
      if (bl.t >= bl.warn && bl.t < bl.warn + BLAST_LINGER && Math.hypot(px - bl.x, py - bl.y) < bl.r) this.hurt(bl.x, bl.y);
      if (bl.t > bl.warn + 0.4) this.blasts.splice(i, 1);
      if (this.over) return;
    }

    // gỗ lăn và cầu gai
    for (let i = this.rollers.length - 1; i >= 0; i--) {
      const r = this.rollers[i];
      r.t += dt;
      if (r.t < r.warn) continue;
      if (!r.started) {
        r.started = true;
        this.env.sfx("whoosh", 0.4);
      }
      const rx = this.rollerX(r, 0);
      const inLane = Math.abs(py - r.y) < r.half;
      let hit = false;
      if (inLane && Math.abs(px - rx) < r.hw + HIT_R * 0.6) hit = this.hurt(rx, py);
      const side = rx > px ? 1 : -1;
      if (r.side !== 0 && side !== r.side && !r.passed) {
        r.passed = true;
        if (!hit && this.inv <= 0 && Math.abs(py - r.y) < r.half + 30) this.perfect();
      }
      r.side = side;
      if (Math.abs(rx) > AW + 80 && Math.sign(rx) === r.dir) this.rollers.splice(i, 1);
      else if (Math.abs(rx) < AW && Math.floor(r.t * 12) !== Math.floor((r.t - dt) * 12)) fx.burst(sx(rx), sy(r.y + r.vis * 0.5), { n: 1, kind: "smoke", color: "#e8d6b0", speed: 60, gravity: -30, r: 8, life: 0.35 });
      if (this.over) return;
    }

    // tia quét
    const pa = Math.atan2(py, px);
    const pd = Math.hypot(px, py);
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      const before = b.t < b.warn;
      b.t += dt;
      b.cd = Math.max(0, b.cd - dt);
      if (b.t >= b.warn + b.dur) {
        this.beams.splice(i, 1);
        continue;
      }
      if (b.t < b.warn) continue;
      if (before) this.env.sfx("zap", 0.7);
      const ang = b.ang + b.omega * (b.t - b.warn);
      for (let k = 0; k < b.arms; k++) {
        const a = ang + (k * TAU) / b.arms;
        const c = Math.cos(a);
        const s = Math.sin(a);
        let hit = false;
        if (px * c + py * s > -4 && Math.abs(-px * s + py * c) < BEAM_W / 2 + HIT_R * 0.6) hit = this.hurt(px - c * 20, py - s * 20);
        const diff = angleDiff(a, pa);
        const last = b.last[k];
        // tia vừa quét qua người chơi mà không trúng: chỉ có thể là lướt xuyên
        if (last !== undefined && last * diff < 0 && Math.abs(diff) < 0.6 && pd > 30 && !hit && this.inv <= 0 && b.cd <= 0) {
          b.cd = 0.5;
          this.perfect();
        }
        b.last[k] = diff;
      }
      if (this.over) return;
    }

    // vòng sóng
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.t += dt;
      if (rg.t < rg.warn) continue;
      const rr = this.ringR(rg, 0);
      if (rr <= 0 || rr > 560) {
        this.rings.splice(i, 1);
        continue;
      }
      const ga = rg.gap + rg.spin * (rg.t - rg.warn);
      const off = Math.abs(angleDiff(ga, pa));
      let hit = false;
      if (pd >= 14 && Math.abs(pd - rr) < rg.thick / 2 + HIT_R * 0.6 && off > rg.gapHalf) hit = this.hurt(px * 0.5, py * 0.5);
      const side = rr > pd ? 1 : -1;
      if (rg.side !== 0 && side !== rg.side && !rg.passed) {
        rg.passed = true;
        // lướt xuyên vòng, hoặc lách qua sát mép khe
        if (!hit && this.inv <= 0 && (off > rg.gapHalf || (rg.gapHalf - off) * pd < 34)) this.perfect();
      }
      rg.side = side;
      if (this.over) return;
    }

    // sàn sập
    let fell = false;
    for (let k = 0; k < this.tileWarn.length; k++) {
      if (this.tileDown[k] > 0) this.tileDown[k] = Math.max(0, this.tileDown[k] - dt);
      if (this.tileWarn[k] > 0) {
        this.tileWarn[k] -= dt;
        if (this.tileWarn[k] <= 0) {
          this.tileWarn[k] = 0;
          this.tileDown[k] = TILE_DOWN;
          fell = true;
          const cx = -AW + (k % TCOLS + 0.5) * TW;
          const cy = -AH + (Math.floor(k / TCOLS) + 0.5) * TH;
          fx.burst(sx(cx), sy(cy), { n: 4, kind: "smoke", color: "#d9c0a0", speed: 120, gravity: -40, r: 12, life: 0.5 });
        }
      }
    }
    if (fell) {
      this.env.sfx("thud", 0.8);
      fx.shake(6, 0.22);
    }
    if (this.tileDown[tileIndex(px, py)] > 0) this.hurt(px, py);
  }

  outcome(): MiniOutcome {
    return {
      score: Math.round(this.score),
      success: this.cleared >= WAVES,
      stats: [
        { label: "Đợt đã vượt", value: `${this.cleared}/${WAVES}` },
        { label: "Né Hoàn Hảo", value: String(this.perfects) },
        { label: "Đợt không trúng đòn", value: String(this.flawless) },
        { label: "Tim còn lại", value: String(Math.max(0, this.hearts)) },
        { label: "Thời gian sống", value: `${Math.round(this.alive)} giây` },
      ],
      events: [{ type: "dodge_wave", n: this.cleared }],
      detail: { waves: this.cleared, perfect: this.perfects, hits: this.hitsTaken, flawless: this.flawless, hearts: Math.max(0, this.hearts) },
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);
    this.paintArena(ctx, time);
    this.paintTelegraphs(ctx, time);

    // vật thể có chiều cao: sắp theo y để che nhau đúng
    const items: [number, () => void][] = [];
    for (const tu of this.turrets) items.push([tu.y, () => this.drawTurret(ctx, tu, time)]);
    if (this.beams.length) items.push([0, () => this.drawPillar(ctx, time)]);
    for (const r of this.rollers) if (r.t >= r.warn) items.push([r.y + r.vis, () => this.drawRoller(ctx, r)]);
    for (const bl of this.blasts) items.push([bl.y, () => this.drawBlast(ctx, bl, time)]);
    for (const bu of this.bursts) items.push([bu.y, () => this.drawBurst(ctx, bu, time)]);
    for (const b of this.bullets) items.push([b.y, () => this.drawBullet(ctx, b, time)]);
    items.push([this.py, () => this.drawPlayer(ctx, time)]);
    items.sort((a, b) => a[0] - b[0]);
    for (const it of items) it[1]();

    fx.draw(ctx);
    ctx.restore();

    const shown = clamp(this.phase === "break" ? this.wave + 1 : this.wave, 1, WAVES);
    hudTop(ctx, view, time, {
      score: this.score, hearts: Math.max(0, this.hearts), heartsMax: this.heartsMax,
      right: `ĐỢT ${shown}/${WAVES}`, rightSub: WAVE_NAMES[shown],
    });
    const R = Math.min(view.right, STAGE_W) - 18;
    const T = Math.max(view.top, 0) + 14;
    // đồng hồ của đợt hiện tại (tự vẽ để không báo đỏ suốt như đồng hồ đếm ngược chung)
    const left = Math.max(0, WAVE_T - this.waveT);
    darkPanel(ctx, STAGE_W / 2 - 110, T, 220, 62, 18);
    label(ctx, this.phase === "end" ? (this.won ? "Chiến thắng!" : "Kết thúc") : this.phase === "break" ? "Chuẩn bị…" : left.toFixed(1), STAGE_W / 2, T + 24, {
      size: this.phase === "wave" ? 26 : 20, color: this.phase === "wave" && left <= 3 ? K.goldLight : K.cream,
    });
    meter(ctx, STAGE_W / 2 - 92, T + 44, 184, 8, this.phase === "wave" ? this.waveT / WAVE_T : this.phase === "end" && this.won ? 1 : 0, { color: K.green });
    if (this.perfects > 0) label(ctx, `Né Hoàn Hảo ×${this.perfects}`, R - 95, T + 82, { size: 17, color: K.perfect });
    if (this.alive < 6 && this.phase !== "end") {
      ctx.globalAlpha = clamp01((6 - this.alive) / 1.2);
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 30, [["W A S D", "Di chuyển"], ["Space", "Lướt (bất tử ngắn)"]]);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / (this.phase === "end" ? 1.8 : 1.4), {
      y: this.phase === "end" ? STAGE_H * 0.4 : 236, size: this.phase === "end" ? 76 : 60, sub: this.bannerSub,
      color: this.phase === "end" ? (this.won ? K.goldLight : K.red) : K.cream,
    });
    paintVignette(ctx, view, 0.3);
    fx.drawFlash(ctx, view);
  }

  /** Đường viền sàn (hình chữ nhật bo góc đã nén trục y). `grow` nới ra ngoài, `dy` dịch xuống. */
  private floorPath(ctx: Ctx, grow = 0, dy = 0) {
    ctx.save();
    ctx.translate(CX, CY + dy);
    ctx.scale(1, KY);
    roundRectPath(ctx, -AW - grow, -AH - grow, (AW + grow) * 2, (AH + grow) * 2, CR + grow);
    ctx.restore();
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    const W = view.right - view.left;
    paintSky(ctx, view, [[0, "#86c9f0"], [1, "#e9f3d2"]], view.top, 120);
    paintClouds(ctx, view, time, { y: 44, n: 5, speed: 7, alpha: 0.85, band: 50, scale: 0.8 });
    // tường thành răng cưa sau khán đài
    ctx.fillStyle = "#c9b393";
    ctx.fillRect(view.left, 70, W, 30);
    for (let x = Math.floor(view.left / 44) * 44; x <= view.right; x += 44) {
      roundRectPath(ctx, x, 54, 26, 22, 4);
      ink(ctx, "#d9c4a0", 2.6);
    }
    ctx.fillStyle = alpha(OUTLINE, 0.5);
    ctx.fillRect(view.left, 68, W, 3);
    // cờ trên tường
    const cols = [K.red, K.blue, K.gold, K.green];
    [372, 462, 800, 900].forEach((fxp, i) => {
      roundRectPath(ctx, fxp - 3, 18, 6, 60, 3);
      ink(ctx, "#8a5a3c", 2.2);
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const u = k / 6;
        const wy = Math.sin(time * 5 + i * 1.7 - u * 4) * 4 * u;
        if (k === 0) ctx.moveTo(fxp + 3, 20);
        else ctx.lineTo(fxp + 3 + u * 46, 20 + wy + u * 4);
      }
      for (let k = 6; k >= 0; k--) {
        const u = k / 6;
        const wy = Math.sin(time * 5 + i * 1.7 - u * 4) * 4 * u;
        ctx.lineTo(fxp + 3 + u * 46, 44 + wy - u * 4);
      }
      ctx.closePath();
      ink(ctx, cols[i], 2.4);
    });
    // ba bậc khán đài đầy khán giả
    const tiers = [{ y: 96, col: "#d9c4a0" }, { y: 142, col: "#ccb38c" }, { y: 188, col: "#bea27a" }];
    const crowd = ["#ff8a7a", "#62a8e8", "#f2c14e", "#7cc576", "#b07be6", "#ffb347", "#9fe8ff", "#ff8fa3"];
    tiers.forEach((tr, row) => {
      ctx.fillStyle = tr.col;
      ctx.fillRect(view.left, tr.y, W, 50);
      const step = 36;
      const start = Math.floor(view.left / step) * step + (row % 2) * 18;
      for (let x = start; x <= view.right + step; x += step) {
        const id = Math.round(x / step) * 7 + row * 131;
        const h = hash(id);
        if (h < 0.12) continue;
        const bob = Math.abs(Math.sin(time * (2.4 + h * 2) + id)) * (2 + this.cheer * 9);
        const cx = x + (h - 0.5) * 8;
        const cy = tr.y + 24 - bob;
        roundRectPath(ctx, cx - 11, cy + 6, 22, 26, 8);
        ink(ctx, crowd[id % crowd.length], 2.2);
        ellipsePath(ctx, cx, cy, 10, 10);
        ink(ctx, hash(id + 3) > 0.5 ? "#fcd9b8" : "#e8b88a", 2.2);
        if (this.cheer > 0.3 && h > 0.5) {
          // giơ tay cổ vũ
          ctx.beginPath();
          ctx.moveTo(cx - 10, cy + 10);
          ctx.lineTo(cx - 15, cy - 6);
          ctx.moveTo(cx + 10, cy + 10);
          ctx.lineTo(cx + 15, cy - 6);
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }
      // mép bậc che nửa người
      ctx.fillStyle = tr.col;
      ctx.fillRect(view.left, tr.y + 40, W, 10);
      ctx.fillStyle = alpha(OUTLINE, 0.45);
      ctx.fillRect(view.left, tr.y + 46, W, 3);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(view.left, tr.y + 40, W, 3);
    });
    // nền cát quanh đấu trường
    paintGround(ctx, view, 238, "#ecd9ae", "#c8a676", "#f6e8c4");
    ctx.fillStyle = "rgba(150,110,70,0.16)";
    for (let i = 0; i < 40; i++) {
      const x = view.left + hash(i * 3.7) * W;
      const y = 250 + hash(i * 9.1) * (Math.max(view.bottom, STAGE_H) - 250);
      ellipsePath(ctx, x, y, 8 + hash(i) * 10, 3 + hash(i + 5) * 2);
      ctx.fill();
    }
    // cột cờ hai bên
    for (const [bx, col] of [[104, "#9fe3a8"], [1176, "#ffb347"]] as const) {
      ctx.fillStyle = "rgba(40,24,46,0.2)";
      ellipsePath(ctx, bx, 560, 30, 9);
      ctx.fill();
      roundRectPath(ctx, bx - 7, 300, 14, 262, 6);
      ink(ctx, "#b98352", 3);
      ellipsePath(ctx, bx, 298, 12, 12);
      ink(ctx, K.gold, 3);
      const sw = Math.sin(time * 2 + bx) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 34, 322);
      ctx.lineTo(bx + 34, 322);
      ctx.lineTo(bx + 34 + sw, 436);
      ctx.lineTo(bx + sw * 0.6, 412);
      ctx.lineTo(bx - 34 + sw, 436);
      ctx.closePath();
      ink(ctx, col, 3.4);
      starPath(ctx, bx + sw * 0.3, 366, 16, 7, 5);
      ink(ctx, K.cream, 2.2);
    }
  }

  private paintArena(ctx: Ctx, time: number) {
    // bóng + gờ đá
    this.floorPath(ctx, 42, 16);
    ctx.fillStyle = "#8f7355";
    ctx.fill();
    this.floorPath(ctx, 42, 0);
    ink(ctx, "#dcc296", 4);
    this.floorPath(ctx, 22, 0);
    ink(ctx, "#c8aa7c", 2, alpha(OUTLINE, 0.4));
    this.floorPath(ctx);
    ink(ctx, "#f3e3bd", 4);
    ctx.save();
    this.floorPath(ctx);
    ctx.clip();
    // ô đá xen kẽ
    for (let j = 0; j < TROWS; j++) {
      for (let i = 0; i < TCOLS; i++) {
        if ((i + j) % 2) {
          ctx.fillStyle = "rgba(190,150,100,0.13)";
          ctx.fillRect(sx(-AW + i * TW), sy(-AH + j * TH), TW, TH * KY);
        }
      }
    }
    ctx.strokeStyle = "rgba(150,110,70,0.26)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 1; i < TCOLS; i++) {
      ctx.moveTo(sx(-AW + i * TW), sy(-AH));
      ctx.lineTo(sx(-AW + i * TW), sy(AH));
    }
    for (let j = 1; j < TROWS; j++) {
      ctx.moveTo(sx(-AW), sy(-AH + j * TH));
      ctx.lineTo(sx(AW), sy(-AH + j * TH));
    }
    ctx.stroke();
    // hoa văn trung tâm
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(1, KY);
    for (const [r, lw] of [[196, 5], [150, 3], [70, 4]]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.strokeStyle = "rgba(170,120,80,0.3)";
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    starPath(ctx, 0, 0, 142, 58, 8, time * 0.05);
    ctx.fillStyle = "rgba(200,150,90,0.2)";
    ctx.fill();
    starPath(ctx, 0, 0, 62, 26, 4, -time * 0.08);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fill();
    ctx.restore();
    // vết cháy sau vụ nổ
    for (const s of this.scorch) {
      ctx.fillStyle = `rgba(70,40,40,${0.3 * (1 - s.t / 1.4)})`;
      ellipsePath(ctx, sx(s.x), sy(s.y), s.r * 0.8, s.r * 0.8 * KY);
      ctx.fill();
    }
    // sàn nứt / đã sập / an toàn
    const anyWarn = this.tileWarn.some((w) => w > 0);
    for (let k = 0; k < this.tileWarn.length; k++) {
      const x = sx(-AW + (k % TCOLS) * TW);
      const y = sy(-AH + Math.floor(k / TCOLS) * TH);
      const h = TH * KY;
      if (this.tileDown[k] > 0) {
        const u = clamp01(this.tileDown[k] / 0.2);
        ctx.fillStyle = alpha("#2f1f2c", 0.92 * u);
        ctx.fillRect(x + 3, y + 3, TW - 6, h - 6);
        ctx.fillStyle = alpha("#6a4a48", 0.8 * u);
        ctx.fillRect(x + 3, y + 3, TW - 6, 12);
      } else if (this.tileWarn[k] > 0) {
        ctx.fillStyle = `rgba(255,90,70,${0.2 + 0.18 * Math.sin(time * 18)})`;
        ctx.fillRect(x + 2, y + 2, TW - 4, h - 4);
        ctx.strokeStyle = alpha(OUTLINE, 0.6);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x + TW * 0.2, y + h * 0.25);
        ctx.lineTo(x + TW * 0.42, y + h * 0.5);
        ctx.lineTo(x + TW * 0.36, y + h * 0.72);
        ctx.moveTo(x + TW * 0.42, y + h * 0.5);
        ctx.lineTo(x + TW * 0.7, y + h * 0.4);
        ctx.lineTo(x + TW * 0.82, y + h * 0.66);
        ctx.stroke();
      } else if (anyWarn) {
        ctx.fillStyle = "rgba(110,220,130,0.24)";
        ctx.fillRect(x + 2, y + 2, TW - 4, h - 4);
      }
    }
    ctx.restore();
  }

  /** Mọi cảnh báo vẽ trên mặt sàn: làn lăn, vòng nổ, tia, khe an toàn, đường ngắm. */
  private paintTelegraphs(ctx: Ctx, time: number) {
    const blink = 0.5 + 0.5 * Math.sin(time * 16);
    ctx.save();
    this.floorPath(ctx);
    ctx.clip();

    // làn gỗ lăn / cầu gai
    const logs = this.rollers.filter((r) => r.kind === "log");
    if (logs.length) {
      for (let ln = 0; ln < 4; ln++) {
        if (logs.some((r) => r.lane === ln)) continue;
        ctx.fillStyle = "rgba(110,220,130,0.22)";
        ctx.fillRect(sx(-AW), sy(-AH + ln * 120), AW * 2, 120 * KY);
      }
    }
    for (const r of this.rollers) {
      const y0 = sy(r.y - r.vis);
      const h = r.vis * 2 * KY;
      const warn = r.t < r.warn;
      ctx.fillStyle = `rgba(255,80,70,${warn ? 0.16 + 0.12 * blink : 0.1})`;
      ctx.fillRect(sx(-AW), y0, AW * 2, h);
      if (warn) {
        // mũi tên chỉ hướng lăn
        ctx.strokeStyle = "rgba(255,80,70,0.7)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const shift = ((time * 160) % 120) * r.dir;
        for (let x = -AW - 120; x <= AW + 120; x += 120) {
          const cx = sx(x + shift);
          ctx.beginPath();
          ctx.moveTo(cx - r.dir * 10, y0 + h * 0.25);
          ctx.lineTo(cx + r.dir * 10, y0 + h * 0.5);
          ctx.lineTo(cx - r.dir * 10, y0 + h * 0.75);
          ctx.stroke();
        }
      }
    }

    // vòng sóng: tô đỏ nhạt cả sân, khe an toàn màu xanh
    for (const rg of this.rings) {
      const warn = rg.t < rg.warn;
      const ga = rg.gap + rg.spin * Math.max(0, rg.t - rg.warn);
      ctx.fillStyle = `rgba(255,80,70,${warn ? 0.06 + 0.06 * blink : 0.05})`;
      ctx.fillRect(sx(-AW), sy(-AH), AW * 2, AH * 2 * KY);
      ctx.save();
      ctx.translate(CX, CY);
      ctx.scale(1, KY);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 640, ga - rg.gapHalf, ga + rg.gapHalf);
      ctx.closePath();
      ctx.restore();
      ctx.fillStyle = `rgba(110,220,130,${warn ? 0.26 + 0.14 * blink : 0.3})`;
      ctx.fill();
      // bản thân vòng sóng
      const rr = warn ? (rg.v < 0 ? 500 : 26) : this.ringR(rg, 0);
      if (rr > 0) {
        ctx.save();
        ctx.translate(CX, CY);
        ctx.scale(1, KY);
        ctx.beginPath();
        ctx.arc(0, 0, rr, ga + rg.gapHalf, ga - rg.gapHalf + TAU);
        ctx.restore();
        ctx.lineCap = "round";
        ctx.strokeStyle = warn ? `rgba(255,80,70,${0.3 + 0.3 * blink})` : OUTLINE;
        ctx.lineWidth = rg.thick + 6;
        ctx.stroke();
        if (!warn) {
          ctx.strokeStyle = "#ff6b6b";
          ctx.lineWidth = rg.thick;
          ctx.stroke();
          ctx.strokeStyle = "#ffd9c8";
          ctx.lineWidth = rg.thick * 0.3;
          ctx.stroke();
        }
      }
    }

    // vùng nổ của thiên thạch và mìn
    for (const bl of this.blasts) {
      if (bl.t >= bl.warn) continue;
      const u = bl.t / bl.warn;
      const x = sx(bl.x);
      const y = sy(bl.y);
      ctx.fillStyle = `rgba(255,80,70,${0.14 + 0.1 * blink * u})`;
      ellipsePath(ctx, x, y, bl.r, bl.r * KY);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,70,60,${0.5 + 0.4 * u})`;
      ctx.lineWidth = 3.4;
      ctx.stroke();
      // bóng lớn dần / vòng đếm ngược
      ctx.fillStyle = bl.kind === "meteor" ? "rgba(60,30,40,0.3)" : "rgba(255,120,60,0.26)";
      ellipsePath(ctx, x, y, bl.r * u, bl.r * u * KY);
      ctx.fill();
    }

    // chùm toả tròn: nan hoa báo hướng đạn
    for (const bu of this.bursts) {
      if (bu.t >= bu.warn) continue;
      const u = bu.t / bu.warn;
      const x = sx(bu.x);
      const y = sy(bu.y);
      ctx.strokeStyle = `rgba(190,110,255,${0.3 + 0.4 * u})`;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < bu.n; k++) {
        const a = bu.phase + (k / bu.n) * TAU;
        ctx.moveTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26 * KY);
        ctx.lineTo(x + Math.cos(a) * (40 + 80 * u), y + Math.sin(a) * (40 + 80 * u) * KY);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(190,110,255,${0.18 + 0.12 * blink})`;
      ellipsePath(ctx, x, y, 34, 34 * KY);
      ctx.fill();
    }

    // tia quét: vạch nhạt khi báo trước, tia thật khi kích hoạt
    for (const b of this.beams) {
      const warn = b.t < b.warn;
      const ang = b.ang + b.omega * Math.max(0, b.t - b.warn);
      const fade = warn ? 1 : clamp01((b.warn + b.dur - b.t) / 0.3);
      for (let k = 0; k < b.arms; k++) {
        const a = ang + (k * TAU) / b.arms;
        const ex = CX + Math.cos(a) * 620;
        const ey = CY + Math.sin(a) * 620 * KY;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.lineTo(ex, ey);
        if (warn) {
          ctx.strokeStyle = `rgba(255,80,70,${0.25 + 0.3 * blink})`;
          ctx.lineWidth = BEAM_W;
          ctx.stroke();
        } else {
          ctx.strokeStyle = `rgba(255,90,70,${0.3 * fade})`;
          ctx.lineWidth = BEAM_W + 18;
          ctx.stroke();
          ctx.strokeStyle = alpha("#ff6b6b", fade);
          ctx.lineWidth = BEAM_W;
          ctx.stroke();
          ctx.strokeStyle = alpha("#fff3e0", fade);
          ctx.lineWidth = BEAM_W * 0.34 + Math.sin(time * 40) * 1.5;
          ctx.stroke();
        }
      }
      if (warn) {
        // mũi tên cong báo chiều quay
        ctx.save();
        ctx.translate(CX, CY);
        ctx.scale(1, KY);
        ctx.beginPath();
        ctx.arc(0, 0, 110, b.ang, b.ang + Math.sign(b.omega) * 0.9, b.omega < 0);
        ctx.restore();
        ctx.strokeStyle = "rgba(255,80,70,0.7)";
        ctx.lineWidth = 6;
        ctx.stroke();
        const ta = b.ang + Math.sign(b.omega) * 0.9;
        sparkle(ctx, CX + Math.cos(ta) * 110, CY + Math.sin(ta) * 110 * KY, 12, "#ff6b6b", time * 3);
      }
    }

    // đường ngắm của tháp đang nạp
    for (const tu of this.turrets) {
      if (tu.charge < 0) continue;
      const u = 1 - tu.charge / tu.warn;
      ctx.beginPath();
      ctx.moveTo(sx(tu.x), sy(tu.y));
      ctx.lineTo(sx(tu.x + Math.cos(tu.aim) * 1100), sy(tu.y + Math.sin(tu.aim) * 1100));
      ctx.strokeStyle = `rgba(255,80,70,${0.18 + 0.4 * u})`;
      ctx.lineWidth = 3 + 5 * u;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTurret(ctx: Ctx, tu: Turret, time: number) {
    const x = sx(tu.x);
    const y = sy(tu.y);
    const charging = tu.charge >= 0;
    const u = charging ? 1 - tu.charge / tu.warn : 0;
    ctx.fillStyle = "rgba(40,24,46,0.22)";
    ellipsePath(ctx, x, y + 2, 30, 11);
    ctx.fill();
    roundRectPath(ctx, x - 20, y - 44, 40, 46, 9);
    ink(ctx, "#b9a58c", 3.4);
    ctx.fillStyle = "rgba(90,60,50,0.18)";
    ctx.fillRect(x - 17, y - 18, 34, 5);
    ellipsePath(ctx, x, y - 44, 22, 11);
    ink(ctx, "#d5c2a6", 3.4);
    // nòng pháo xoay theo hướng ngắm
    const a = Math.atan2(Math.sin(tu.aim) * KY, Math.cos(tu.aim));
    const kick = tu.flash * 8;
    ctx.save();
    ctx.translate(x, y - 46);
    ctx.rotate(a);
    roundRectPath(ctx, 4 - kick, -8, 32, 16, 6);
    ink(ctx, charging ? `rgb(255,${Math.round(180 - 100 * u)},${Math.round(120 - 60 * u)})` : "#7a6a78", 3);
    roundRectPath(ctx, 30 - kick, -10, 8, 20, 4);
    ink(ctx, "#5a4a5a", 2.6);
    ctx.restore();
    ellipsePath(ctx, x, y - 46, 12, 9);
    ink(ctx, charging && Math.sin(time * 30) > 0 ? "#ff6b6b" : "#8f7f8c", 3);
    if (charging || tu.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x + Math.cos(a) * 34, y - 46 + Math.sin(a) * 34, 20 + 26 * Math.max(u, tu.flash), "#ffb070", 0.5 + 0.4 * Math.max(u, tu.flash));
      ctx.restore();
    }
  }

  private drawPillar(ctx: Ctx, time: number) {
    ctx.fillStyle = "rgba(40,24,46,0.24)";
    ellipsePath(ctx, CX, CY + 2, 30, 12);
    ctx.fill();
    roundRectPath(ctx, CX - 22, CY - 14, 44, 20, 8);
    ink(ctx, "#b9a58c", 3.4);
    ctx.beginPath();
    ctx.moveTo(CX, CY - 78);
    ctx.lineTo(CX + 16, CY - 44);
    ctx.lineTo(CX + 10, CY - 12);
    ctx.lineTo(CX - 10, CY - 12);
    ctx.lineTo(CX - 16, CY - 44);
    ctx.closePath();
    ink(ctx, "#ff8a7a", 3.4);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.moveTo(CX - 2, CY - 70);
    ctx.lineTo(CX - 11, CY - 44);
    ctx.lineTo(CX - 5, CY - 20);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, CX, CY - 46, 54 + Math.sin(time * 9) * 6, "#ff8a7a", 0.6);
    ctx.restore();
  }

  private drawRoller(ctx: Ctx, r: Roller) {
    const x = sx(this.rollerX(r, 0));
    const spin = (this.rollerX(r, 0) / 24) * r.dir;
    if (r.kind === "log") {
      const y0 = sy(r.y - r.half);
      const y1 = sy(r.y + r.half);
      ctx.fillStyle = "rgba(40,24,46,0.22)";
      roundRectPath(ctx, x - 30, y0 + 4, 60, y1 - y0 + 6, 20);
      ctx.fill();
      roundRectPath(ctx, x - 24, y0 - 26, 48, y1 - y0 + 26, 22);
      ink(ctx, "#b07a48", 4);
      // vân gỗ chạy theo chiều lăn
      ctx.strokeStyle = alpha("#7a4a34", 0.55);
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let k = 0; k < 3; k++) {
        const off = Math.sin(spin + k * 2.1) * 18;
        ctx.beginPath();
        ctx.moveTo(x + off, y0 - 12);
        ctx.lineTo(x + off, y1 - 26);
        ctx.stroke();
      }
      ellipsePath(ctx, x, y1 - 18, 24, 17);
      ink(ctx, "#e3b684", 3.4);
      ellipsePath(ctx, x, y1 - 18, 13, 9);
      ink(ctx, null, 2, alpha("#7a4a34", 0.6));
      ellipsePath(ctx, x, y1 - 18, 4, 3);
      ctx.fillStyle = "#7a4a34";
      ctx.fill();
    } else {
      const y = sy(r.y);
      ctx.fillStyle = "rgba(40,24,46,0.24)";
      ellipsePath(ctx, x, y + 2, 28, 10);
      ctx.fill();
      // gai xoay theo quãng đường lăn
      for (let k = 0; k < 8; k++) {
        const a = spin + (k / 8) * TAU;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * 38, y - 26 + Math.sin(a) * 38);
        ctx.lineTo(x + Math.cos(a + 0.26) * 22, y - 26 + Math.sin(a + 0.26) * 22);
        ctx.lineTo(x + Math.cos(a - 0.26) * 22, y - 26 + Math.sin(a - 0.26) * 22);
        ctx.closePath();
        ink(ctx, "#dfe7f0", 2.6);
      }
      ellipsePath(ctx, x, y - 26, 26, 26);
      ink(ctx, "#8f9db0", 4);
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ellipsePath(ctx, x - 9, y - 36, 8, 5, -0.5);
      ctx.fill();
    }
  }

  private drawBlast(ctx: Ctx, bl: Blast, time: number) {
    const x = sx(bl.x);
    const y = sy(bl.y);
    if (bl.t >= bl.warn) {
      // vụ nổ: cầu lửa phồng ra rồi tan
      const u = clamp01((bl.t - bl.warn) / 0.4);
      ctx.globalAlpha = 1 - u;
      ellipsePath(ctx, x, y - 16 * (1 - u), bl.r * (0.5 + 0.5 * ease.outCubic(u)), bl.r * (0.5 + 0.5 * ease.outCubic(u)) * 0.8);
      ink(ctx, "#ffb347", 4);
      ellipsePath(ctx, x, y - 20 * (1 - u), bl.r * 0.5 * (1 - u * 0.5), bl.r * 0.4 * (1 - u * 0.5));
      ctx.fillStyle = "#fff3b0";
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    const u = bl.t / bl.warn;
    if (bl.kind === "meteor") {
      const hgt = Math.pow(1 - u, 1.6) * 560;
      const mx = x + hgt * 0.22;
      const my = y - hgt - 20;
      // đuôi lửa
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, mx, my, 60, "#ff9a4a", 0.7);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(mx - 22, my - 6);
      ctx.quadraticCurveTo(mx + 26, my - 70, mx + 40, my - 130);
      ctx.quadraticCurveTo(mx + 30, my - 60, mx + 24, my + 6);
      ctx.closePath();
      ctx.fillStyle = "rgba(255,170,80,0.7)";
      ctx.fill();
      drawRockShape(ctx, mx, my + 26, 28, 52, "#9a7a6a", bl.seed);
    } else {
      // mìn hẹn giờ: đèn chớp nhanh dần
      ctx.fillStyle = "rgba(40,24,46,0.24)";
      ellipsePath(ctx, x, y + 2, 20, 8);
      ctx.fill();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.3;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * 24, y - 14 + Math.sin(a) * 20);
        ctx.lineTo(x + Math.cos(a + 0.3) * 14, y - 14 + Math.sin(a + 0.3) * 12);
        ctx.lineTo(x + Math.cos(a - 0.3) * 14, y - 14 + Math.sin(a - 0.3) * 12);
        ctx.closePath();
        ink(ctx, "#8f9db0", 2.2);
      }
      ellipsePath(ctx, x, y - 14, 17, 15);
      ink(ctx, "#5a4a5a", 3.4);
      const on = Math.sin(time * (8 + 34 * u * u)) > 0;
      ellipsePath(ctx, x, y - 18, 6, 6);
      ink(ctx, on ? "#ff5a5a" : "#7a2b3a", 2.2);
      if (on) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, x, y - 18, 26, "#ff6b6b", 0.7);
        ctx.restore();
      }
      // vòng đếm ngược
      ctx.beginPath();
      ctx.arc(x, y - 14, 30, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - u));
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.strokeStyle = u > 0.66 ? K.red : K.gold;
      ctx.lineWidth = 3.6;
      ctx.stroke();
    }
  }

  private drawBurst(ctx: Ctx, bu: Burst, time: number) {
    const x = sx(bu.x);
    const y = sy(bu.y);
    const u = clamp01(bu.t / bu.warn);
    const r = 10 + 12 * ease.outBack(u);
    const bob = Math.sin(time * 6) * 3;
    ctx.fillStyle = "rgba(40,24,46,0.22)";
    ellipsePath(ctx, x, y + 2, r, r * 0.4);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y - 26 + bob, r * 3, "#c08cff", 0.4 + 0.4 * u);
    ctx.restore();
    starPath(ctx, x, y - 26 + bob, r * 1.3, r * 0.7, 6, time * 3);
    ink(ctx, "#b07be6", 3);
    ellipsePath(ctx, x, y - 26 + bob, r * 0.5, r * 0.5);
    ctx.fillStyle = "#f3e6ff";
    ctx.fill();
  }

  private drawBullet(ctx: Ctx, b: Bullet, time: number) {
    const x = sx(b.x);
    const y = sy(b.y);
    ctx.fillStyle = "rgba(40,24,46,0.22)";
    ellipsePath(ctx, x, y + 1, b.r, b.r * 0.45);
    ctx.fill();
    const col = b.hue ? "#b07be6" : "#ff7a59";
    const cy = y - 15 + Math.sin(time * 9 + b.x * 0.05) * 1.5;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, cy, b.r * 2.6, col, 0.5);
    ctx.restore();
    ellipsePath(ctx, x, cy, b.r + 1, b.r + 1);
    ink(ctx, col, 2.8);
    ellipsePath(ctx, x - b.r * 0.25, cy - b.r * 0.25, b.r * 0.42, b.r * 0.42);
    ctx.fillStyle = "#fff6e0";
    ctx.fill();
  }

  private drawPlayer(ctx: Ctx, time: number) {
    const x = sx(this.px);
    const y = sy(this.py);
    // vệt lướt
    for (const g of this.ghosts) {
      drawHero(ctx, this.env, sx(g.x), sy(g.y), { scale: 1.3, angle: g.face, anim: "dash", u: 0.5, time, alpha: 0.32 * (1 - g.t / 0.28), shadow: false, flash: 0.6 });
    }
    // vòng hồi chiêu lướt quanh chân
    const k = 1 - this.dashCd / DASH_CD;
    ctx.beginPath();
    ctx.ellipse(x, y, 25, 25 * KY, 0, 0, TAU);
    ctx.strokeStyle = alpha(OUTLINE, 0.35);
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y, 25, 25 * KY, 0, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(k));
    ctx.strokeStyle = k >= 1 ? "#9fe8ff" : "#62a8e8";
    ctx.lineWidth = k >= 1 ? 4.4 : 3.4;
    ctx.lineCap = "round";
    ctx.stroke();
    const dead = this.phase === "end" && !this.won;
    const anim = dead ? "death" : this.won ? "victory" : this.dashT > 0 ? "dash" : this.hitT < 0.35 ? "hit" : this.moving ? "run" : "idle";
    const u = dead ? clamp01((1.7 - this.endT) / 0.9) : this.dashT > 0 ? 1 - this.dashT / DASH_T : clamp01(this.hitT / 0.35);
    const blinkOff = this.inv > 0 && !dead && Math.sin(time * 34) > 0;
    drawHero(ctx, this.env, x, y, {
      scale: 1.3, angle: this.won ? Math.PI / 2 : this.face, anim, u, time,
      alpha: blinkOff ? 0.35 : 1, flash: this.hitT < 0.15 ? 0.7 : 0,
    });
    if (this.dashInv > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, y - 40, 60, "#9fe8ff", 0.5);
      ctx.restore();
    }
  }
}

/** Giữ một điểm trong sàn chữ nhật bo góc (đã trừ bán kính người chơi). */
export function clampArena(x: number, y: number): [number, number] {
  let cx = clamp(x, -AW + PR, AW - PR);
  let cy = clamp(y, -AH + PR, AH - PR);
  const ix = AW - CR;
  const iy = AH - CR;
  if (Math.abs(cx) > ix && Math.abs(cy) > iy) {
    const ox = Math.sign(cx) * ix;
    const oy = Math.sign(cy) * iy;
    const d = Math.hypot(cx - ox, cy - oy);
    const max = CR - PR;
    if (d > max) {
      cx = ox + ((cx - ox) / d) * max;
      cy = oy + ((cy - oy) / d) * max;
    }
  }
  return [cx, cy];
}

function tileIndex(x: number, y: number) {
  const i = clamp(Math.floor((x + AW) / TW), 0, TCOLS - 1);
  const j = clamp(Math.floor((y + AH) / TH), 0, TROWS - 1);
  return j * TCOLS + i;
}

export const SPEEDS = { walk: SPEED, dash: DASH_SPEED, dashTime: DASH_T, dashInv: DASH_INV };

export const create: MiniFactory = (env) => new DodgeGame(env);
