/**
 * Đào Kho Báu (Group A): trò suy luận trên lưới đất nghiêng 2.5D.
 *
 * Mỗi ô đã đào hiện khoảng cách Chebyshev (số bước, đi chéo cũng tính một bước)
 * tới kho báu CHƯA tìm gần nhất; ô có bẫy còn ẩn ở tám ô xung quanh hiện thêm
 * đầu lâu kèm số bẫy. Tìm thấy một kho báu thì mọi con số được tính lại ngay.
 *
 * Điểm (nhân hệ số độ khó): rương chính 400, kho báu nhỏ 120, cổ vật 200, mỗi
 * lượt thừa 25 (chỉ khi đã có rương chính), bẫy −50 và mất thêm 2 lượt.
 */

import { clamp, clamp01, ease, lerp, TAU } from "../core/math";
import type { MatBag } from "../meta/materials";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, darkPanel, drawHero, hash, hints, hudTop, K, keycap, label, MiniFx, paintClouds, paintGround, paintHills,
  paintMoon, paintMotes, paintSky, paintStars, paintSun, paintTufts, paintVignette, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

export type DigKind = "empty" | "chest" | "coins" | "herbs" | "tablet" | "relic" | "trap";
export type DigEnd = "all" | "out" | "stop" | "idle" | "quit";

export interface DigCell {
  kind: DigKind;
  dug: boolean;
  flag: boolean;
  /** Thời gian từ lúc lộ ra (âm = đang chờ nhát xẻng chạm đất). */
  openT: number;
  /** Diễn hoạt bật số (âm = chờ sóng lan tới). */
  popT: number;
  flagT: number;
  bump: number;
  gold: number;
  herb: number;
  rune: number;
  enh: number;
}

/** Thông số theo độ khó. `relic`: [xác suất có 1 cổ vật, xác suất có thêm cái thứ hai]. */
export const DIG_TIERS = [
  { n: 5, tile: 150, digs: 12, traps: 3, relic: [0.35, 0], mult: 1, gold: 1, enh: 0 },
  { n: 6, tile: 128, digs: 14, traps: 5, relic: [0.6, 0], mult: 1.2, gold: 1.35, enh: 0.35 },
  { n: 7, tile: 112, digs: 16, traps: 7, relic: [1, 0.3], mult: 1.4, gold: 1.7, enh: 0.6 },
];

export const DIG_SCORE = { chest: 400, small: 120, relic: 200, left: 25, trap: -50 };
/** Trần cứng của kinh tế mỗi lượt. */
export const DIG_CAP = { gold: 500, rune: 4, herb: 5, enh: 1 };
const SCANS = 3;
const TRAP_EXTRA = 2;
/** Không thao tác gì trong ngần này giây thì tự thu dọn (trò không có đồng hồ). */
export const DIG_IDLE = 60;
const HARD_CAP = 600;
const END_DUR = 1.9;
const OX = STAGE_W / 2;
const OY = 172;
const HORIZON = 138;
const THICK = 26;

const NUM_COLORS = ["#ffffff", "#ff8266", "#ffb347", "#ffe58a", "#b6f0a0", "#9fe8ff", "#c4c8ff"];
const TREASURE: Record<DigKind, boolean> = { empty: false, trap: false, chest: true, coins: true, herbs: true, tablet: true, relic: true };

interface Theme {
  sky: [number, string][];
  night: boolean;
  far: string;
  near: string;
  groundTop: string;
  groundBot: string;
  tileA: string;
  tileB: string;
  side: string;
  side2: string;
  pit: string;
  wall: string;
  tuft: string;
  tuftLight: string;
  mark: string;
}

const THEMES: Theme[] = [
  {
    sky: [[0, "#7fcdf0"], [0.6, "#cdeee0"], [1, "#fdf0c4"]], night: false, far: "#f0d8a4", near: "#e8c98a",
    groundTop: "#f4dea6", groundBot: "#deb672", tileA: "#ecc98a", tileB: "#e3bc7a", side: "#c08c56", side2: "#a87446",
    pit: "#8f5e40", wall: "#6f4630", tuft: "rgba(150,170,90,0.85)", tuftLight: "rgba(226,236,160,0.85)", mark: "#d9b978",
  },
  {
    sky: [[0, "#ff9f6e"], [0.55, "#ffcf96"], [1, "#ffe9c2"]], night: false, far: "#dba87e", near: "#c98e64",
    groundTop: "#e6bd88", groundBot: "#c4905c", tileA: "#ddb07a", tileB: "#d2a26c", side: "#a8744c", side2: "#8f5f3e",
    pit: "#7c4e38", wall: "#603a2c", tuft: "rgba(160,140,80,0.85)", tuftLight: "rgba(236,214,150,0.85)", mark: "#b98a62",
  },
  {
    sky: [[0, "#2a2858"], [0.55, "#5b4a8c"], [1, "#c9869c"]], night: true, far: "#6c5c90", near: "#5a4a7c",
    groundTop: "#a0869c", groundBot: "#6e5878", tileA: "#b99a96", tileB: "#ad8c8a", side: "#7c5c66", side2: "#684a58",
    pit: "#573a4a", wall: "#432a3a", tuft: "rgba(110,120,130,0.85)", tuftLight: "rgba(190,190,210,0.8)", mark: "#4a3c68",
  },
];

const cheb = (r1: number, c1: number, r2: number, c2: number) => Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));

export class DigGame implements MiniGame {
  done = false;
  score = 0;
  readonly n: number;
  readonly cells: DigCell[] = [];
  digsLeft: number;
  digsUsed = 0;
  scansLeft = SCANS;
  scanArmed = false;
  /** Các lần quét đã dùng; số trong vùng được tính lại theo kho báu còn ẩn. */
  scans: { r: number; c: number; t: number }[] = [];
  foundChest = false;
  foundSmall = 0;
  foundRelics = 0;
  trapsHit = 0;
  gold = 0;
  herb = 0;
  rune = 0;
  enh = 0;
  smallTotal = 0;
  relicTotal = 0;
  reason: DigEnd | null = null;
  leftBonus = 0;
  t = 0;
  idleT = 0;
  /** > 0: đang chờ bấm Space lần hai để xác nhận dừng khi chưa có rương chính. */
  confirmT = 0;
  hover = -1;

  private readonly cfg: (typeof DIG_TIERS)[number];
  private readonly theme: Theme;
  private readonly W: number;
  private readonly H: number;
  private fx = new MiniFx();
  private swing = new Swing(0.4);
  private later: { t: number; fn: () => void }[] = [];
  private endT = 0;
  private bannerT = 9;
  private bannerText = "";
  private bannerSub = "";
  private mx = OX;
  private my = STAGE_H / 2;
  private home: { x: number; y: number };
  private hero = { x: 0, y: 0, sx: 0, sy: 0, tx: 0, ty: 0, hop: 1, stay: 0, ang: 0.45, moving: false, mood: "" as "" | "joy" | "ouch", moodT: 0 };
  private digPulse = 0;
  private scanFlash = 0;

  constructor(private env: MiniEnv) {
    const tier = clamp(Math.round(env.tier), 0, 2);
    const cfg = DIG_TIERS[tier];
    this.cfg = cfg;
    this.theme = THEMES[tier];
    this.n = cfg.n;
    this.W = cfg.tile;
    this.H = cfg.tile / 2;
    this.digsLeft = cfg.digs;
    const n = cfg.n;
    for (let i = 0; i < n * n; i++) {
      this.cells.push({ kind: "empty", dug: false, flag: false, openT: 0, popT: 1, flagT: 1, bump: 0, gold: 0, herb: 0, rune: 0, enh: 0 });
    }
    // rải kho báu và bẫy: mọi thứ (kể cả phần thưởng) được gieo sẵn theo seed
    const rng = env.rng;
    const order = rng.shuffle(Array.from({ length: n * n }, (_, i) => i));
    let k = 0;
    const put = (kind: DigKind) => {
      const c = this.cells[order[k++]];
      c.kind = kind;
      return c;
    };
    const chest = put("chest");
    chest.gold = Math.round(rng.int(60, 100) * cfg.gold);
    chest.herb = 1;
    chest.rune = tier >= 1 ? 1 : 0;
    chest.enh = cfg.enh > 0 && rng.chance(cfg.enh) ? 1 : 0;
    this.smallTotal = rng.int(2, 3);
    const kinds = rng.shuffle<DigKind>(["coins", "herbs", "tablet"]);
    for (let j = 0; j < this.smallTotal; j++) {
      const c = put(kinds[j]);
      if (c.kind === "coins") c.gold = Math.round(rng.int(30, 50) * cfg.gold);
      else if (c.kind === "herbs") {
        c.herb = rng.int(1, 2);
        c.gold = Math.round(rng.int(8, 14) * cfg.gold);
      } else {
        c.rune = tier === 0 ? 1 : rng.int(1, 2);
        c.gold = Math.round(rng.int(8, 14) * cfg.gold);
      }
    }
    this.relicTotal = rng.chance(cfg.relic[0]) ? 1 : 0;
    if (this.relicTotal && rng.chance(cfg.relic[1])) this.relicTotal = 2;
    for (let j = 0; j < this.relicTotal; j++) put("relic");
    for (let j = 0; j < cfg.traps; j++) put("trap");

    const L = this.corner("L");
    this.home = { x: L.x - 62, y: L.y + 62 };
    this.hero.x = this.hero.tx = this.home.x;
    this.hero.y = this.hero.ty = this.home.y;
  }

  /* ------------------------------- hình học ------------------------------- */

  /** Tâm ô (r, c) trên sân khấu. */
  center(r: number, c: number) {
    return { x: OX + ((c - r) * this.W) / 2, y: OY + ((c + r + 1) * this.H) / 2 };
  }

  /** Chỉ số ô dưới điểm (x, y), −1 nếu ngoài lưới. */
  cellAt(x: number, y: number) {
    const u = (x - OX) / (this.W / 2);
    const v = (y - OY) / (this.H / 2);
    const c = Math.floor((u + v) / 2);
    const r = Math.floor((v - u) / 2);
    return r >= 0 && c >= 0 && r < this.n && c < this.n ? r * this.n + c : -1;
  }

  private corner(which: "T" | "L" | "R" | "B") {
    const hw = (this.n * this.W) / 2;
    const hh = (this.n * this.H) / 2;
    if (which === "T") return { x: OX, y: OY };
    if (which === "L") return { x: OX - hw, y: OY + hh };
    if (which === "R") return { x: OX + hw, y: OY + hh };
    return { x: OX, y: OY + hh * 2 };
  }

  private inGrid(r: number, c: number) {
    return r >= 0 && c >= 0 && r < this.n && c < this.n;
  }

  /* --------------------------- thông tin hiển thị -------------------------- */

  get mult() {
    return this.cfg.mult;
  }

  /** Số kho báu (rương chính, kho báu nhỏ, cổ vật) còn nằm dưới đất. */
  get treasuresLeft() {
    let k = 0;
    for (const c of this.cells) if (TREASURE[c.kind] && !c.dug) k++;
    return k;
  }

  /** Khoảng cách Chebyshev từ (r, c) tới kho báu chưa tìm gần nhất; 0 nếu không còn kho báu nào. */
  distanceAt(r: number, c: number) {
    let best = 0;
    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      if (!TREASURE[cell.kind] || cell.dug) continue;
      const d = cheb(r, c, Math.floor(i / this.n), i % this.n);
      if (best === 0 || d < best) best = d;
    }
    return best;
  }

  /** Số bẫy còn ẩn ở tám ô quanh (r, c). */
  trapsAround(r: number, c: number) {
    let k = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if ((!dr && !dc) || !this.inGrid(r + dr, c + dc)) continue;
        const cell = this.cells[(r + dr) * this.n + c + dc];
        if (cell.kind === "trap" && !cell.dug) k++;
      }
    }
    return k;
  }

  /** Số kho báu chưa tìm trong vùng 3×3 quanh (r, c): thứ máy dò báo. */
  treasuresIn3x3(r: number, c: number) {
    let k = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!this.inGrid(r + dr, c + dc)) continue;
        const cell = this.cells[(r + dr) * this.n + c + dc];
        if (TREASURE[cell.kind] && !cell.dug) k++;
      }
    }
    return k;
  }

  /** Đúng những gì đang vẽ trên ô đã đào: con số khoảng cách và số bẫy. null nếu ô chưa đào. */
  shown(r: number, c: number): { num: number; traps: number } | null {
    if (!this.inGrid(r, c) || !this.cells[r * this.n + c].dug) return null;
    return { num: this.distanceAt(r, c), traps: this.trapsAround(r, c) };
  }

  /* -------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.swing.update(dt);
    this.t += dt;
    this.stepAnim(dt);
    const moved = Math.abs(inp.mx - this.mx) + Math.abs(inp.my - this.my) > 0.5;
    this.mx = inp.mx;
    this.my = inp.my;
    this.hover = this.cellAt(inp.mx, inp.my);
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.done = true;
      return;
    }
    if (this.done) return;

    const active = moved || inp.downP || inp.rightP || inp.altP || inp.actionP || inp.pressed.length > 0;
    this.idleT = active ? 0 : this.idleT + dt;
    this.confirmT = Math.max(0, this.confirmT - dt);

    if (inp.altP) this.toggleScanner();
    if (inp.rightP && this.hover >= 0) this.toggleFlag(Math.floor(this.hover / this.n), this.hover % this.n);
    if (inp.downP && this.hover >= 0) {
      const r = Math.floor(this.hover / this.n);
      const c = this.hover % this.n;
      if (this.scanArmed) this.scan(r, c);
      else this.dig(r, c);
    }
    if (inp.actionP && !this.reason) this.stop();

    if (!this.reason && (this.idleT >= DIG_IDLE || this.t >= HARD_CAP)) this.finish("idle");
  }

  private stepAnim(dt: number) {
    this.bannerT += dt;
    this.digPulse = Math.max(0, this.digPulse - dt * 2.5);
    this.scanFlash = Math.max(0, this.scanFlash - dt * 1.6);
    for (const c of this.cells) {
      if (c.dug) c.openT += dt;
      c.popT += dt;
      c.flagT += dt;
      c.bump = Math.max(0, c.bump - dt * 4);
    }
    for (const s of this.scans) s.t += dt;
    for (let i = this.later.length - 1; i >= 0; i--) {
      this.later[i].t -= dt;
      if (this.later[i].t <= 0) {
        const fn = this.later[i].fn;
        this.later.splice(i, 1);
        fn();
      }
    }
    // nhân vật: nhảy tới ô đang đào, đứng một lát rồi đi bộ về chỗ nghỉ
    const h = this.hero;
    h.moodT = Math.max(0, h.moodT - dt);
    if (h.hop < 1) {
      h.hop = Math.min(1, h.hop + dt / 0.17);
      const e = ease.outCubic(h.hop);
      h.x = lerp(h.sx, h.tx, e);
      h.y = lerp(h.sy, h.ty, e);
      h.moving = false;
    } else if (h.stay > 0) {
      h.stay -= dt;
      h.moving = false;
    } else {
      const dx = this.home.x - h.x;
      const dy = this.home.y - h.y;
      const d = Math.hypot(dx, dy);
      if (d > 2) {
        const step = Math.min(d, 430 * dt);
        h.x += (dx / d) * step;
        h.y += (dy / d) * step;
        h.ang = Math.atan2(dy, dx);
        h.moving = true;
      } else {
        h.moving = false;
        h.ang = 0.45;
      }
    }
  }

  private add(points: number, x: number, y: number, color: string, delay = 0) {
    this.score = Math.max(0, this.score + points);
    const show = () => this.fx.text(x, y, `${points > 0 ? "+" : ""}${points}`, color, Math.abs(points) >= 300 ? 38 : 28, 1.1);
    if (delay > 0) this.later.push({ t: delay, fn: show });
    else show();
  }

  /** Bật / tắt máy dò. */
  toggleScanner() {
    if (this.reason) return;
    if (this.scanArmed) {
      this.scanArmed = false;
      this.env.sfx("ui", 0.5);
      return;
    }
    if (this.scansLeft <= 0) {
      this.env.sfx("block", 0.6);
      this.fx.text(this.mx, this.my - 30, "Hết máy dò!", K.miss, 22);
      return;
    }
    this.scanArmed = true;
    this.env.sfx("telegraph", 0.5);
  }

  /** Cắm hoặc gỡ cờ trên ô chưa đào. */
  toggleFlag(r: number, c: number) {
    if (this.reason || !this.inGrid(r, c)) return false;
    const cell = this.cells[r * this.n + c];
    if (cell.dug) return false;
    cell.flag = !cell.flag;
    cell.flagT = 0;
    const p = this.center(r, c);
    this.env.sfx(cell.flag ? "pop" : "ui", 0.6);
    if (cell.flag) this.fx.burst(p.x, p.y, { n: 5, kind: "smoke", color: "#e6c796", speed: 80, gravity: -30, r: 6, life: 0.4 });
    return true;
  }

  /** Quét vùng 3×3 quanh (r, c). Không tốn lượt đào. Trả về số kho báu trong vùng, −1 nếu không quét được. */
  scan(r: number, c: number) {
    if (this.reason || !this.inGrid(r, c)) return -1;
    const p = this.center(r, c);
    const old = this.scans.find((s) => s.r === r && s.c === c);
    if (old) {
      // vùng này đã quét rồi: chỉ nháy lại kết quả, không tốn thêm lần quét
      old.t = 0;
      this.scanArmed = false;
      this.env.sfx("ui", 0.5);
      return this.treasuresIn3x3(r, c);
    }
    if (this.scansLeft <= 0) return -1;
    this.scansLeft -= 1;
    this.scanArmed = false;
    this.scans.push({ r, c, t: 0 });
    const k = this.treasuresIn3x3(r, c);
    this.scanFlash = 1;
    this.env.sfx("zap", 0.6);
    this.env.note(k > 0 ? 7 + k * 2 : -5, 0.2, 0.12);
    this.fx.ring(p.x, p.y, "#7ef0e0", 12, this.W * 1.5, 0.55, 6);
    this.fx.ring(p.x, p.y, "#ffffff", 8, this.W * 0.9, 0.4, 4);
    this.fx.text(p.x, p.y - 44, k > 0 ? `${k} kho báu quanh đây!` : "Không có gì quanh đây", k > 0 ? "#9ff5e6" : K.cream, 26, 1.4);
    return k;
  }

  /** Đào ô (r, c). Trả về thứ vừa lộ ra, hoặc null nếu không đào được (đã đào, có cờ, đã kết thúc). */
  dig(r: number, c: number): DigKind | null {
    if (this.reason || this.done || !this.inGrid(r, c)) return null;
    const i = r * this.n + c;
    const cell = this.cells[i];
    const p = this.center(r, c);
    if (cell.dug) {
      cell.bump = 1;
      this.env.sfx("tick", 0.4);
      return null;
    }
    if (cell.flag) {
      cell.flagT = 0;
      cell.bump = 1;
      this.env.sfx("block", 0.6);
      this.fx.text(p.x, p.y - 40, "Ô đang cắm cờ", K.cream, 20);
      return null;
    }
    // nhát đầu tiên không bao giờ trúng bẫy: dời bẫy sang một ô trống khác
    if (this.digsUsed === 0 && cell.kind === "trap") {
      const free: number[] = [];
      this.cells.forEach((o, j) => {
        if (o.kind === "empty" && j !== i) free.push(j);
      });
      if (free.length) {
        this.cells[this.env.rng.pick(free)].kind = "trap";
        cell.kind = "empty";
      }
    }
    this.digsUsed += 1;
    this.digsLeft -= 1;
    this.confirmT = 0;
    cell.dug = true;
    cell.openT = -0.15;
    cell.popT = -0.2;
    this.digPulse = 1;
    this.heroTo(p.x, p.y);
    this.env.sfx("swing", 0.5);
    const kind = cell.kind;
    const th = this.theme;
    const dirt = [th.tileA, th.side, lighten(th.tileA, 0.3)];
    this.later.push({
      t: 0.15,
      fn: () => {
        this.env.sfx("chop", 0.7);
        this.fx.burst(p.x, p.y - 6, { n: 12, kind: "chip", color: dirt, speed: 300, angle: -Math.PI / 2, spread: 2.2, gravity: 900, r: 7, life: 0.6 });
        this.fx.burst(p.x, p.y, { n: 5, kind: "smoke", color: lighten(th.tileA, 0.2), speed: 90, gravity: -30, r: 10, life: 0.5 });
      },
    });

    if (kind === "trap") {
      this.trapsHit += 1;
      const lost = Math.min(TRAP_EXTRA, this.digsLeft);
      this.digsLeft -= lost;
      this.add(Math.round(DIG_SCORE.trap * this.mult), p.x, p.y - 50, K.red, 0.15);
      this.hero.mood = "ouch";
      this.hero.moodT = 0.7;
      this.later.push({
        t: 0.15,
        fn: () => {
          this.env.sfx("explode", 0.8);
          this.env.sfx("hurt", 0.6);
          this.fx.burst(p.x, p.y - 10, { n: 22, kind: "smoke", color: ["#7a6a78", "#a89aa6", "#57485a"], speed: 240, gravity: -90, r: 16, life: 1.1, drag: 2.4 });
          this.fx.burst(p.x, p.y - 10, { n: 10, kind: "chip", color: ["#fff6e0", "#c9b8a8"], speed: 380, gravity: 900, r: 6 });
          this.fx.ring(p.x, p.y, "#ff6b6b", 14, this.W * 1.1, 0.45, 7);
          this.fx.shake(15, 0.45);
          this.fx.flash("#ff5a5a", 0.26);
          if (lost > 0) this.fx.text(p.x, p.y - 96, `Bẫy! −${lost} lượt đào`, K.red, 26, 1.4);
          else this.fx.text(p.x, p.y - 96, "Bẫy!", K.red, 26, 1.4);
        },
      });
    } else if (TREASURE[kind]) {
      this.found(i, cell, p);
    } else {
      // ô trống: nốt càng cao khi càng gần kho báu
      const d = this.distanceAt(r, c);
      this.later.push({ t: 0.17, fn: () => this.env.note(14 - Math.min(d, 6) * 3, 0.16, 0.11) });
    }

    if (this.treasuresLeft === 0) this.finish("all");
    else if (this.digsLeft <= 0) this.finish("out");
    return kind;
  }

  private found(i: number, cell: DigCell, p: { x: number; y: number }) {
    const fr = Math.floor(i / this.n);
    const fc = i % this.n;
    this.gold += cell.gold;
    this.herb += cell.herb;
    this.rune += cell.rune;
    this.enh += cell.enh;
    // các con số quanh đó được tính lại: bật sóng lan từ kho báu ra
    this.cells.forEach((o, j) => {
      if (o.dug && j !== i) o.popT = -(0.3 + cheb(fr, fc, Math.floor(j / this.n), j % this.n) * 0.07);
    });
    const loot: string[] = [];
    if (cell.gold) loot.push(`+${cell.gold} vàng`);
    if (cell.herb) loot.push(`+${cell.herb} Thảo Dược`);
    if (cell.rune) loot.push(`+${cell.rune} Mảnh Cổ Ngữ`);
    if (cell.enh) loot.push(`+${cell.enh} Đá Cường Hoá`);
    const say = (delay: number) => loot.forEach((s, k) => this.later.push({ t: delay + k * 0.22, fn: () => this.fx.text(p.x, p.y - 96 - k * 4, s, K.cream, 21, 1.3) }));
    if (cell.kind === "chest") {
      this.foundChest = true;
      this.add(Math.round(DIG_SCORE.chest * this.mult), p.x, p.y - 70, K.goldLight, 0.5);
      this.hero.mood = "joy";
      this.hero.moodT = 1.6;
      this.bannerT = 0;
      this.bannerText = "TÌM THẤY RƯƠNG CỔ!";
      this.bannerSub = "Space để dừng nhận lượt thừa, hoặc đào tiếp tìm thêm";
      this.later.push({
        t: 0.5,
        fn: () => {
          this.env.sfx("fanfare", 0.8);
          this.env.sfx("coin", 0.7);
          this.fx.burst(p.x, p.y - 24, { n: 26, kind: "star", color: ["#fff0a8", "#ffd34d", "#ffffff"], speed: 420, gravity: 500, r: 9, life: 1.1 });
          this.fx.burst(p.x, p.y - 24, { n: 18, kind: "spark", color: ["#ffe58a", "#ffffff"], speed: 300, gravity: 120, r: 10, life: 0.9 });
          this.fx.ring(p.x, p.y - 10, "#ffe58a", 16, this.W * 1.6, 0.6, 8);
          this.fx.flash("#fff3b0", 0.4);
          this.fx.shake(8, 0.3);
        },
      });
      say(0.9);
    } else if (cell.kind === "relic") {
      this.foundRelics += 1;
      this.add(Math.round(DIG_SCORE.relic * this.mult), p.x, p.y - 70, "#e2c4ff", 0.4);
      this.hero.mood = "joy";
      this.hero.moodT = 1.1;
      this.later.push({
        t: 0.4,
        fn: () => {
          this.env.sfx("upgrade", 0.8);
          this.fx.burst(p.x, p.y - 22, { n: 18, kind: "spark", color: ["#d7b8ff", "#ffffff", "#b07be6"], speed: 320, gravity: 120, r: 10, life: 1 });
          this.fx.ring(p.x, p.y - 10, "#d7b8ff", 14, this.W * 1.3, 0.55, 7);
          this.fx.text(p.x, p.y - 100, "CỔ VẬT!", "#e2c4ff", 30, 1.4);
          this.fx.flash("#d7b8ff", 0.25);
        },
      });
    } else {
      this.foundSmall += 1;
      this.add(Math.round(DIG_SCORE.small * this.mult), p.x, p.y - 70, K.goldLight, 0.35);
      this.later.push({
        t: 0.35,
        fn: () => {
          this.env.sfx(cell.kind === "coins" ? "coin" : "loot", 0.8);
          this.env.note(12, 0.18, 0.12);
          this.fx.burst(p.x, p.y - 18, { n: 12, kind: "spark", color: ["#fff0a8", "#ffffff"], speed: 260, gravity: 160, r: 8, life: 0.8 });
          this.fx.ring(p.x, p.y - 8, "#ffffff", 12, this.W * 0.9, 0.4, 5);
        },
      });
      say(0.7);
    }
  }

  private heroTo(x: number, y: number) {
    const h = this.hero;
    h.sx = h.x;
    h.sy = h.y;
    h.tx = x - this.W * 0.3;
    h.ty = y - this.H * 0.06;
    h.hop = 0;
    h.stay = 1;
    h.ang = 0.5;
    this.swing.start();
  }

  /** Space: dừng và nhận thưởng. Chưa có rương chính thì phải bấm hai lần. */
  stop() {
    if (this.reason) return;
    if (this.foundChest || this.confirmT > 0) {
      this.finish("stop");
      return;
    }
    this.confirmT = 3.5;
    this.env.sfx("telegraph", 0.5);
  }

  private finish(reason: DigEnd) {
    if (this.reason) return;
    this.reason = reason;
    this.scanArmed = false;
    this.confirmT = 0;
    if (this.foundChest && this.digsLeft > 0) {
      this.leftBonus = Math.round(this.digsLeft * DIG_SCORE.left * this.mult);
      this.score += this.leftBonus;
    }
    this.endT = END_DUR;
    this.bannerT = reason === "all" && this.digsUsed > 0 ? -0.9 : -0.35;
    this.bannerText = reason === "all" ? "KHAI QUẬT TRỌN VẸN!" : reason === "out" ? "HẾT LƯỢT ĐÀO!" : reason === "idle" ? "THU DỌN THÔI!" : "THU DỌN!";
    this.bannerSub = this.leftBonus > 0 ? `+${this.leftBonus} điểm cho ${this.digsLeft} lượt thừa` : this.foundChest ? "" : "Chưa tìm thấy rương chính";
    this.later.push({ t: 0.35, fn: () => this.env.sfx(this.foundChest ? "victory" : "fail", 0.7) });
  }

  finishEarly() {
    this.finish("quit");
    this.endT = 0;
    this.done = true;
  }

  outcome(): MiniOutcome {
    const loot: MatBag = {};
    if (this.herb > 0) loot.herb = Math.min(DIG_CAP.herb, this.herb);
    if (this.rune > 0) loot.rune_fragment = Math.min(DIG_CAP.rune, this.rune);
    if (this.enh > 0) loot.enh_stone = Math.min(DIG_CAP.enh, this.enh);
    return {
      score: Math.max(0, Math.round(this.score)),
      success: this.foundChest,
      stats: [
        { label: "Rương chính", value: this.foundChest ? "Đã tìm thấy" : "Chưa thấy" },
        { label: "Kho báu nhỏ", value: `${this.foundSmall}/${this.smallTotal}` },
        { label: "Cổ vật", value: this.relicTotal ? `${this.foundRelics}/${this.relicTotal}` : "Bãi này không có" },
        { label: "Bẫy dính phải", value: String(this.trapsHit) },
        { label: "Lượt đào còn thừa", value: String(this.digsLeft) },
      ],
      loot,
      gold: Math.min(DIG_CAP.gold, this.gold),
      events: [{ type: "treasure", n: (this.foundChest ? 1 : 0) + this.foundSmall }],
      detail: { relics: Math.min(2, this.foundRelics) },
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);
    this.drawBoard(ctx, time);
    this.drawHeroNow(ctx, time);
    this.drawRopes(ctx, true);
    fx.draw(ctx);
    ctx.restore();
    this.drawHud(ctx, view, time);
    paintVignette(ctx, view, this.theme.night ? 0.42 : 0.26);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    const th = this.theme;
    const par = (this.mx - OX) * 0.012;
    paintSky(ctx, view, th.sky, view.top, HORIZON + 24);
    if (th.night) {
      paintStars(ctx, view, time, 46, 7, HORIZON - 18);
      paintMoon(ctx, 936, 60, 24);
    } else paintSun(ctx, 936, 62, 28, "#fff3b0", this.cfg.n === 6 ? "#ffb070" : "#ffd98a");
    paintClouds(ctx, view, time, { y: 58, n: 4, speed: 6, alpha: th.night ? 0.2 : 0.8, band: 46, scale: 0.62, seed: 4 });
    paintHills(ctx, view, { baseY: HORIZON - 4, amp: 26, color: th.far, seed: 2, wave: 300, shift: par });
    this.drawLandmarks(ctx, par * 1.6);
    paintHills(ctx, view, { baseY: HORIZON + 8, amp: 10, color: th.near, seed: 8, wave: 380, shift: par * 2.2 });
    paintGround(ctx, view, HORIZON + 16, th.groundTop, th.groundBot);
    // gợn cát và sỏi rải trên bãi
    const w = view.right - view.left;
    ctx.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const x = view.left + hash(i * 3.7 + 1) * w;
      const y = HORIZON + 40 + hash(i * 5.3 + 2) * (Math.max(view.bottom, STAGE_H) - HORIZON - 50);
      const s = 0.6 + ((y - HORIZON) / 560) * 0.9;
      ctx.strokeStyle = i % 2 ? alpha(darken(th.groundBot, 0.25), 0.28) : "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(x - 26 * s, y);
      ctx.quadraticCurveTo(x, y - 6 * s, x + 26 * s, y);
      ctx.stroke();
      if (i % 3 === 0) {
        ellipsePath(ctx, x + 40 * s, y + 10 * s, 7 * s, 4 * s);
        ink(ctx, darken(th.groundBot, 0.12), 1.8, alpha(OUTLINE, 0.5));
      }
    }
    paintTufts(ctx, view, { y0: HORIZON + 34, y1: Math.max(view.bottom, STAGE_H), n: 40, seed: 13, color: th.tuft, light: th.tuftLight });
    this.drawTable(ctx, 170, 266, time);
    this.drawTent(ctx, 1118, 276);
    this.drawCrates(ctx, 1148, 566);
    this.drawMound(ctx, 92, 556);
    this.drawRopes(ctx, false);
    if (th.night) {
      const L = this.corner("L");
      const R = this.corner("R");
      this.drawTorch(ctx, L.x - 26, L.y - 34, time);
      this.drawTorch(ctx, R.x + 26, R.y - 34, time + 1.7);
    }
    paintMotes(ctx, view, time, th.night ? 16 : 10, th.night ? "#ffd9a0" : "#fff6d0", 5);
  }

  /** Bóng cảnh xa trên đường chân trời: cọ (Bãi Cát), cột đổ (Phế Tích), kim tự tháp (Lăng Mộ). */
  private drawLandmarks(ctx: Ctx, shift: number) {
    const th = this.theme;
    const col = th.mark;
    const y = HORIZON + 6;
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineCap = "round";
    if (this.cfg.n === 5) {
      for (const [px, s] of [[90, 1], [330, 0.7], [1010, 0.8], [1215, 1.1]] as const) {
        const x = px - shift;
        ctx.lineWidth = 6 * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 8 * s, y - 34 * s, x - 4 * s, y - 62 * s);
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + (i - 2.5) * 0.62;
          ctx.beginPath();
          ctx.ellipse(x - 4 * s + Math.cos(a) * 17 * s, y - 62 * s + Math.sin(a) * 9 * s + 5 * s, 19 * s, 5.5 * s, a * 0.6, 0, TAU);
          ctx.fill();
        }
      }
    } else if (this.cfg.n === 6) {
      for (const [px, h] of [[70, 62], [118, 40], [300, 70], [352, 70], [1030, 54], [1190, 74], [1240, 34]] as const) {
        const x = px - shift;
        roundRectPath(ctx, x - 9, y - h, 18, h, 3);
        ctx.fill();
        roundRectPath(ctx, x - 13, y - h - 6, 26, 8, 3);
        ctx.fill();
      }
      roundRectPath(ctx, 288 - shift, y - 86, 76, 12, 4);
      ctx.fill();
    } else {
      for (const [px, s] of [[150, 1.2], [300, 0.7], [1090, 1], [1230, 0.6]] as const) {
        const x = px - shift;
        ctx.beginPath();
        ctx.moveTo(x - 90 * s, y);
        ctx.lineTo(x, y - 82 * s);
        ctx.lineTo(x + 90 * s, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,220,240,0.1)";
        ctx.beginPath();
        ctx.moveTo(x, y - 82 * s);
        ctx.lineTo(x + 90 * s, y);
        ctx.lineTo(x + 18 * s, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = col;
      }
    }
  }

  /** Bàn gỗ trải bản đồ kho báu và chiếc đèn lồng. */
  private drawTable(ctx: Ctx, x: number, y: number, time: number) {
    ctx.fillStyle = "rgba(60,30,40,0.2)";
    ellipsePath(ctx, x + 6, y + 4, 92, 14);
    ctx.fill();
    for (const lx of [-62, 66]) {
      roundRectPath(ctx, x + lx - 5, y - 20, 10, 24, 3);
      ink(ctx, "#9a6238", 2.6);
    }
    ctx.beginPath();
    ctx.moveTo(x - 68, y - 48);
    ctx.lineTo(x + 62, y - 48);
    ctx.lineTo(x + 84, y - 20);
    ctx.lineTo(x - 82, y - 20);
    ctx.closePath();
    ink(ctx, "#c98a4a", 3);
    roundRectPath(ctx, x - 82, y - 20, 166, 9, 3);
    ink(ctx, "#a86e3a", 3);
    // bản đồ giấy da
    ctx.beginPath();
    ctx.moveTo(x - 48, y - 45);
    ctx.lineTo(x + 26, y - 45);
    ctx.lineTo(x + 38, y - 24);
    ctx.lineTo(x - 58, y - 24);
    ctx.closePath();
    ink(ctx, "#fff0c8", 2.4);
    ctx.strokeStyle = "#b98352";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x - 42, y - 30);
    ctx.quadraticCurveTo(x - 20, y - 44, x - 2, y - 33);
    ctx.quadraticCurveTo(x + 8, y - 28, x + 16, y - 36);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#e0523c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 13, y - 40);
    ctx.lineTo(x + 21, y - 32);
    ctx.moveTo(x + 21, y - 40);
    ctx.lineTo(x + 13, y - 32);
    ctx.stroke();
    // đèn lồng
    const lx = x + 58;
    const ly = y - 34;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, lx, ly - 12, 34 + Math.sin(time * 7) * 2, "#ffd27a", this.theme.night ? 0.8 : 0.4);
    ctx.restore();
    roundRectPath(ctx, lx - 8, ly - 22, 16, 22, 4);
    ink(ctx, "#ffe58a", 2.4);
    roundRectPath(ctx, lx - 10, ly - 26, 20, 6, 3);
    ink(ctx, "#7a5a54", 2.2);
    roundRectPath(ctx, lx - 10, ly - 2, 20, 5, 2);
    ink(ctx, "#7a5a54", 2.2);
  }

  /** Lều vải của đoàn khảo cổ. */
  private drawTent(ctx: Ctx, x: number, y: number) {
    ctx.fillStyle = "rgba(60,30,40,0.2)";
    ellipsePath(ctx, x + 14, y + 4, 104, 15);
    ctx.fill();
    // mái bên
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 112);
    ctx.lineTo(x + 66, y - 98);
    ctx.lineTo(x + 108, y - 8);
    ctx.lineTo(x + 34, y);
    ctx.closePath();
    ink(ctx, "#ecc994", 3.2);
    // mặt trước
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 112);
    ctx.lineTo(x + 34, y);
    ctx.lineTo(x - 74, y);
    ctx.closePath();
    ink(ctx, "#fff0d2", 3.2);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#ee7a62";
    ctx.fillRect(x - 80, y - 16, 120, 8);
    ctx.fillRect(x - 80, y - 34, 120, 5);
    ctx.restore();
    // cửa lều
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 66);
    ctx.lineTo(x + 2, y);
    ctx.lineTo(x - 42, y);
    ctx.closePath();
    ink(ctx, "#7a4a3c", 2.6);
    // cờ nhỏ trên nóc
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 112);
    ctx.lineTo(x - 20, y - 138);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 138);
    ctx.lineTo(x + 2, y - 131);
    ctx.lineTo(x - 20, y - 124);
    ctx.closePath();
    ink(ctx, "#f2c14e", 2.2);
  }

  /** Thùng gỗ, bình gốm và chổi quét bụi ở góc phải. */
  private drawCrates(ctx: Ctx, x: number, y: number) {
    ctx.fillStyle = "rgba(60,30,40,0.2)";
    ellipsePath(ctx, x, y + 3, 78, 12);
    ctx.fill();
    roundRectPath(ctx, x - 52, y - 54, 62, 54, 6);
    ink(ctx, "#c98a4a", 3);
    ctx.strokeStyle = alpha(OUTLINE, 0.6);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 52, y - 36);
    ctx.lineTo(x + 10, y - 36);
    ctx.moveTo(x - 52, y - 18);
    ctx.lineTo(x + 10, y - 18);
    ctx.moveTo(x - 46, y - 50);
    ctx.lineTo(x + 4, y - 4);
    ctx.stroke();
    // bình gốm
    ctx.beginPath();
    ctx.moveTo(x + 26, y - 34);
    ctx.quadraticCurveTo(x + 10, y - 16, x + 22, y);
    ctx.lineTo(x + 50, y);
    ctx.quadraticCurveTo(x + 62, y - 16, x + 46, y - 34);
    ctx.lineTo(x + 46, y - 42);
    ctx.lineTo(x + 26, y - 42);
    ctx.closePath();
    ink(ctx, "#e39a6a", 3);
    ctx.fillStyle = "#fff0d2";
    ctx.fillRect(x + 20, y - 20, 32, 4);
    // chổi
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 66, y - 2);
    ctx.lineTo(x - 82, y - 46);
    ctx.stroke();
    ctx.strokeStyle = "#e8c98a";
    ctx.lineWidth = 3;
    ctx.stroke();
    roundRectPath(ctx, x - 76, y - 12, 18, 12, 3);
    ink(ctx, "#fff0d2", 2.2);
  }

  /** Đống đất đã sàng ở góc trái. */
  private drawMound(ctx: Ctx, x: number, y: number) {
    const th = this.theme;
    ctx.fillStyle = "rgba(60,30,40,0.18)";
    ellipsePath(ctx, x, y + 3, 70, 11);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 62, y);
    ctx.quadraticCurveTo(x - 40, y - 44, x - 8, y - 50);
    ctx.quadraticCurveTo(x + 34, y - 40, x + 62, y);
    ctx.closePath();
    ink(ctx, th.side, 3);
    ctx.fillStyle = alpha(lighten(th.side, 0.4), 0.7);
    ellipsePath(ctx, x - 16, y - 36, 16, 6, -0.3);
    ctx.fill();
    ellipsePath(ctx, x + 30, y - 6, 8, 5);
    ink(ctx, "#d8cfc0", 2);
  }

  private drawTorch(ctx: Ctx, x: number, y: number, time: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y - 34, 70 + Math.sin(time * 9) * 5, "#ffb060", 0.6);
    ctx.restore();
    roundRectPath(ctx, x - 3, y - 30, 6, 46, 3);
    ink(ctx, "#7a4a34", 2.2);
    const f = Math.sin(time * 11) * 2;
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 30);
    ctx.quadraticCurveTo(x - 9 + f, y - 44, x + f * 0.6, y - 56);
    ctx.quadraticCurveTo(x + 9 + f, y - 44, x + 8, y - 30);
    ctx.closePath();
    ink(ctx, "#ffb347", 2.2);
    ellipsePath(ctx, x, y - 36, 3.5, 6);
    ctx.fillStyle = "#fff3b0";
    ctx.fill();
  }

  /** Bốn cọc và dây căng quanh ô khai quật. `front` = nửa dây phía người xem. */
  private drawRopes(ctx: Ctx, front: boolean) {
    const T = this.corner("T");
    const L = this.corner("L");
    const R = this.corner("R");
    const B = this.corner("B");
    const st = [
      { x: T.x, y: T.y - 20 }, { x: L.x - 56, y: L.y + 6 }, { x: R.x + 56, y: R.y + 6 }, { x: B.x, y: B.y + THICK + 34 },
    ];
    const rope = (a: number, b: number) => {
      const p = st[a];
      const q = st[b];
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 30);
      ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - 16, q.x, q.y - 30);
      ctx.lineCap = "round";
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = "#f6e6c6";
      ctx.lineWidth = 3;
      ctx.stroke();
      // nơ vải đỏ giữa dây
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2 - 23;
      ctx.beginPath();
      ctx.moveTo(mx - 6, my);
      ctx.lineTo(mx + 6, my);
      ctx.lineTo(mx, my + 13);
      ctx.closePath();
      ink(ctx, "#ee7a62", 2);
    };
    const stake = (i: number) => {
      const p = st[i];
      ctx.fillStyle = "rgba(60,30,40,0.2)";
      ellipsePath(ctx, p.x + 3, p.y + 1, 11, 4);
      ctx.fill();
      roundRectPath(ctx, p.x - 5, p.y - 36, 10, 38, 4);
      ink(ctx, "#b98352", 2.6);
      roundRectPath(ctx, p.x - 6, p.y - 38, 12, 7, 3);
      ink(ctx, "#ee7a62", 2.2);
    };
    if (!front) {
      rope(0, 1);
      rope(0, 2);
      stake(0);
    } else {
      rope(1, 3);
      rope(3, 2);
      stake(1);
      stake(2);
      stake(3);
    }
  }

  private rh(ctx: Ctx, x: number, y: number, hw: number, hh: number) {
    ctx.beginPath();
    ctx.moveTo(x, y - hh);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x - hw, y);
    ctx.closePath();
  }

  private drawBoard(ctx: Ctx, time: number) {
    const th = this.theme;
    const n = this.n;
    const T = this.corner("T");
    const L = this.corner("L");
    const R = this.corner("R");
    const B = this.corner("B");
    // bóng đổ của khối đất
    ctx.fillStyle = "rgba(60,30,40,0.24)";
    this.rh(ctx, OX + 10, L.y + THICK + 12, (R.x - L.x) / 2 + 12, (B.y - T.y) / 2 + 6);
    ctx.fill();
    // hai mặt bên lộ tầng đất
    ctx.beginPath();
    ctx.moveTo(L.x, L.y);
    ctx.lineTo(B.x, B.y);
    ctx.lineTo(B.x, B.y + THICK);
    ctx.lineTo(L.x, L.y + THICK);
    ctx.closePath();
    ink(ctx, th.side, 3.4);
    ctx.beginPath();
    ctx.moveTo(B.x, B.y);
    ctx.lineTo(R.x, R.y);
    ctx.lineTo(R.x, R.y + THICK);
    ctx.lineTo(B.x, B.y + THICK);
    ctx.closePath();
    ink(ctx, th.side2, 3.4);
    ctx.lineWidth = 3;
    ctx.strokeStyle = alpha(darken(th.side2, 0.3), 0.55);
    ctx.beginPath();
    ctx.moveTo(L.x + 4, L.y + 13);
    ctx.lineTo(B.x, B.y + 12);
    ctx.lineTo(R.x - 4, R.y + 13);
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const u = hash(i * 2.9 + n);
      const left = i % 2 === 0;
      const ax = left ? lerp(L.x, B.x, u) : lerp(B.x, R.x, u);
      const ay = (left ? lerp(L.y, B.y, u) : lerp(B.y, R.y, u)) + 8 + hash(i * 7.1) * 12;
      ellipsePath(ctx, ax, ay, 5 + hash(i) * 4, 3);
      ctx.fillStyle = alpha(lighten(th.side, 0.5), 0.6);
      ctx.fill();
    }
    // mặt trên
    this.rh(ctx, OX, L.y, (R.x - L.x) / 2 + 2, (B.y - T.y) / 2 + 1);
    ink(ctx, darken(th.tileB, 0.2), 3.4);

    for (let s = 0; s <= 2 * n - 2; s++) {
      for (let r = Math.max(0, s - n + 1); r <= Math.min(n - 1, s); r++) this.drawTile(ctx, r, s - r, time);
    }
    this.drawOverlays(ctx, time);
    for (let s = 0; s <= 2 * n - 2; s++) {
      for (let r = Math.max(0, s - n + 1); r <= Math.min(n - 1, s); r++) this.drawContent(ctx, r, s - r, time);
    }
  }

  /** Lớp 1: mặt đất của ô (chưa đào) hoặc cái hố có chiều sâu (đã đào). */
  private drawTile(ctx: Ctx, r: number, c: number, time: number) {
    const th = this.theme;
    const i = r * this.n + c;
    const cell = this.cells[i];
    const { x, y } = this.center(r, c);
    const hw = this.W / 2;
    const hh = this.H / 2;
    const s = this.W / 112;
    const hov = i === this.hover && !this.reason;
    const base = (r + c) % 2 ? th.tileA : th.tileB;
    const open = cell.dug && cell.openT >= 0;
    if (!open) {
      const lift = (hov ? 4 : 0) - cell.bump * 3 * Math.sin(cell.bump * 9);
      this.rh(ctx, x, y, hw - 1.5, hh - 0.75);
      ctx.fillStyle = darken(base, 0.22);
      ctx.fill();
      this.rh(ctx, x, y - 3 - lift, hw - 4, hh - 2);
      ink(ctx, hov ? lighten(base, this.scanArmed ? 0.2 : 0.45) : base, 2, alpha(OUTLINE, 0.6));
      // vệt sáng mép trên + sỏi nhỏ
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - hw * 0.62, y - 4 - lift - hh * 0.2);
      ctx.lineTo(x - hw * 0.1, y - 4 - lift - hh * 0.66);
      ctx.stroke();
      const hsh = hash(i * 1.37 + this.n);
      ctx.fillStyle = alpha(darken(base, 0.3), 0.35);
      ellipsePath(ctx, x + (hsh - 0.5) * hw * 0.8, y - 2 - lift + (hash(i * 2.9) - 0.4) * hh * 0.6, 5 * s, 2.4 * s);
      ctx.fill();
      ellipsePath(ctx, x + (hash(i * 4.1) - 0.5) * hw * 0.7, y - 4 - lift + (hash(i * 6.3) - 0.6) * hh * 0.5, 3 * s, 1.6 * s);
      ctx.fill();
      if (hov && !cell.flag && !this.scanArmed) {
        this.rh(ctx, x, y - 3 - lift, hw - 5, hh - 2.5);
        ctx.strokeStyle = alpha("#ffffff", 0.55 + 0.35 * Math.sin(time * 6));
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      return;
    }
    // ô đã đào: miệng hố bung ra, thấy hai vách sau và đáy sâu
    const k = cell.openT < 0.24 ? lerp(0.3, 1, ease.outBack(cell.openT / 0.24)) : 1;
    const depth = 13 * s;
    this.rh(ctx, x, y, hw - 1.5, hh - 0.75);
    ink(ctx, darken(base, 0.1), 1.6, alpha(OUTLINE, 0.45));
    const traps = this.trapsAround(r, c);
    const blown = cell.kind === "trap";
    ctx.save();
    this.rh(ctx, x, y, (hw - 7) * k, (hh - 3.5) * k);
    ctx.clip();
    ctx.fillStyle = th.wall;
    ctx.fillRect(x - hw, y - hh, hw * 2, hh * 2);
    ctx.fillStyle = lighten(th.wall, 0.14);
    ctx.fillRect(x, y - hh, hw, hh * 2);
    this.rh(ctx, x, y + depth, (hw - 7) * k, (hh - 3.5) * k);
    ctx.fillStyle = blown ? darken(th.pit, 0.45) : th.pit;
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ellipsePath(ctx, x, y + depth + hh * 0.3, hw * 0.5, hh * 0.3);
    ctx.fill();
    ctx.restore();
    this.rh(ctx, x, y, (hw - 7) * k, (hh - 3.5) * k);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = "round";
    ctx.stroke();
    if (hov) {
      this.rh(ctx, x, y, hw - 3, hh - 1.5);
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    // mặt đất nứt quanh hố khi có bẫy còn ẩn ở gần
    if (traps > 0 && !blown) {
      ctx.strokeStyle = alpha("#5a1f2a", 0.8);
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let j = 0; j < 4; j++) {
        const a = hash(i * 3.3 + j * 1.9) * TAU;
        const dx = Math.cos(a);
        const dy = Math.sin(a) * 0.5;
        const kx = Math.cos(a + 1.3) * 5 * s;
        const ky = Math.sin(a + 1.3) * 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(x + dx * hw * 0.46, y + dy * hw * 0.46);
        ctx.lineTo(x + dx * hw * 0.62 + kx, y + dy * hw * 0.62 + ky);
        ctx.lineTo(x + dx * hw * 0.78 - kx * 0.6, y + dy * hw * 0.78 - ky * 0.6);
        ctx.lineTo(x + dx * hw * 0.9, y + dy * hw * 0.9);
        ctx.stroke();
      }
    }
  }

  /** Lớp 2: vùng tô sáng (vòng ô ứng với con số đang trỏ, vùng quét của máy dò). */
  private drawOverlays(ctx: Ctx, time: number) {
    const n = this.n;
    const hw = this.W / 2;
    const hh = this.H / 2;
    const hv = this.hover;
    const paint = (r: number, c: number, color: string, a: number) => {
      const p = this.center(r, c);
      const cell = this.cells[r * n + c];
      const up = cell.dug && cell.openT >= 0 ? 0 : 3;
      this.rh(ctx, p.x, p.y - up, hw - 4, hh - 2);
      ctx.fillStyle = alpha(color, a);
      ctx.fill();
    };
    if (this.reason) return;
    if (this.scanArmed && hv >= 0) {
      const hr = Math.floor(hv / n);
      const hc = hv % n;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (this.inGrid(hr + dr, hc + dc)) paint(hr + dr, hc + dc, "#58e6d4", 0.3 + 0.16 * Math.sin(time * 7 + dr + dc));
        }
      }
      return;
    }
    // trỏ vào một con số: tô các ô chưa đào nằm đúng ở khoảng cách đó
    if (hv >= 0 && this.cells[hv].dug && this.cells[hv].openT >= 0) {
      const hr = Math.floor(hv / n);
      const hc = hv % n;
      const d = this.distanceAt(hr, hc);
      if (d > 0) {
        for (let i = 0; i < n * n; i++) {
          const r = Math.floor(i / n);
          const c = i % n;
          if (!this.cells[i].dug && cheb(hr, hc, r, c) === d) paint(r, c, NUM_COLORS[Math.min(d, 6)], 0.3 + 0.14 * Math.sin(time * 5));
        }
      }
    }
    // vùng của các lần quét: hiện rõ ngay sau khi quét, hoặc khi trỏ vào ô tâm
    for (const sc of this.scans) {
      const a = Math.max(sc.t < 2.6 ? 1 - sc.t / 2.6 : 0, hv === sc.r * n + sc.c ? 0.8 : 0);
      if (a <= 0.02) continue;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) if (this.inGrid(sc.r + dr, sc.c + dc)) paint(sc.r + dr, sc.c + dc, "#58e6d4", 0.3 * a);
      }
    }
  }

  /** Lớp 3: thứ nằm trong hố, con số, đầu lâu, cờ, huy hiệu máy dò. */
  private drawContent(ctx: Ctx, r: number, c: number, time: number) {
    const i = r * this.n + c;
    const cell = this.cells[i];
    const { x, y } = this.center(r, c);
    const hw = this.W / 2;
    const hh = this.H / 2;
    const s = this.W / 112;
    const open = cell.dug && cell.openT >= 0;
    if (!open) {
      const lift = i === this.hover && !this.reason ? 4 : 0;
      if (cell.flag) drawFlag(ctx, x, y - 3 - lift, s, cell.flagT, time + i);
      // khi ván kết thúc: hé lộ những gì còn nằm dưới đất
      if (this.reason && !cell.dug && cell.kind !== "empty") {
        const a = clamp01((END_DUR - this.endT) / 0.5) * 0.72;
        ctx.globalAlpha = a;
        if (cell.kind === "trap") drawSkull(ctx, x, y - 6, 11 * s);
        else drawItem(ctx, cell.kind, x, y + 6 * s, s * 0.82, 1, time);
        ctx.globalAlpha = 1;
      }
    } else {
      const sh = this.shown(r, c);
      const num = sh ? sh.num : 0;
      const traps = sh ? sh.traps : 0;
      const pop = cell.popT >= 0 && cell.popT < 0.32 ? 1 + 0.45 * Math.sin((cell.popT / 0.32) * Math.PI) : 1;
      const col = NUM_COLORS[Math.min(num, 6)];
      const hasItem = cell.kind !== "empty";
      if (hasItem) {
        const u = clamp01((cell.openT - 0.08) / 0.45);
        const rise = ease.outBack(u);
        const iy = y + 9 * s + (1 - rise) * 16 * s;
        if (cell.kind === "trap") drawTrap(ctx, x, iy, s, cell.openT, time);
        else drawItem(ctx, cell.kind, x, iy, s * (0.4 + 0.6 * rise), clamp01((cell.openT - 0.3) / 0.45), time + i);
        // ô có vật: con số thu nhỏ ở mép dưới
        if (num > 0 && cell.openT > 0.3) {
          ctx.globalAlpha = 0.95;
          label(ctx, String(num), x + hw * 0.42, y + hh * 0.34, { size: 17 * s * pop, color: col, lw: 4 });
          if (traps > 0) drawSkull(ctx, x - hw * 0.44, y + hh * 0.3, 7 * s, "#ffb4a8");
          if (traps > 0) label(ctx, String(traps), x - hw * 0.44 + 12 * s, y + hh * 0.36, { size: 14 * s, color: "#ff9a8a", lw: 3.4 });
          ctx.globalAlpha = 1;
        }
      } else {
        const appear = clamp01((cell.openT - 0.1) / 0.2);
        const sc = ease.outBack(appear) * pop;
        const nx = traps > 0 ? x - hw * 0.2 : x;
        const ny = y + 5 * s;
        if (cell.popT >= 0 && cell.popT < 0.32) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawGlow(ctx, nx, ny, 30 * s, col, 0.5 * (1 - cell.popT / 0.32));
          ctx.restore();
        }
        if (appear > 0 && num > 0) label(ctx, String(num), nx, ny, { size: 30 * s * sc, color: col, lw: 5 * s + 1 });
        if (appear > 0 && traps > 0) {
          const bx = x + hw * 0.22;
          const wob = 1 + 0.06 * Math.sin(time * 5 + i);
          drawSkull(ctx, bx, ny - 3 * s, 10 * s * wob, "#fff6e0");
          label(ctx, String(traps), bx + 17 * s, ny + 5 * s, { size: 19 * s, color: "#ff8a7a", lw: 4 });
        }
      }
    }
    const sc = this.scans.find((q) => q.r === r && q.c === c);
    if (sc) {
      const k = this.treasuresIn3x3(r, c);
      const bx = x;
      const by = y - hh * 0.62 - (open ? 0 : 3);
      const pop = sc.t < 0.3 ? ease.outBack(sc.t / 0.3) : 1;
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(pop, pop);
      roundRectPath(ctx, -17 * s, -9 * s, 34 * s, 18 * s, 9 * s);
      ink(ctx, "#1f6f78", 2.2);
      ctx.strokeStyle = "#9ff5e6";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-7 * s, 0, 4.4 * s, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-7 * s, 0, 1.4 * s, 0, TAU);
      ctx.fillStyle = "#9ff5e6";
      ctx.fill();
      label(ctx, String(k), 7 * s, 1, { size: 14 * s, color: k > 0 ? "#ffe58a" : "#d8f6f0", lw: 0 });
      ctx.restore();
    }
  }

  private drawHeroNow(ctx: Ctx, time: number) {
    const h = this.hero;
    const lift = h.hop < 1 ? Math.sin(h.hop * Math.PI) * 30 : 0;
    const won = !!this.reason && this.foundChest;
    const joy = h.mood === "joy" && h.moodT > 0;
    const ouch = h.mood === "ouch" && h.moodT > 0 && !this.swing.active;
    drawHero(ctx, this.env, h.x, h.y - lift, {
      scale: 1.62, angle: h.ang, time, tool: "shovel",
      anim: this.swing.active ? "chop" : ouch ? "hit" : joy || won ? "victory" : h.moving ? "run" : "idle",
      u: this.swing.active ? this.swing.u : ouch ? 1 - h.moodT / 0.7 : 0,
      face: ouch ? "hurt" : joy || won ? "happy" : undefined,
    });
  }

  private drawHud(ctx: Ctx, view: MiniView, time: number) {
    const L = Math.max(view.left, 0) + 18;
    const R = Math.min(view.right, STAGE_W) - 18;
    const T = Math.max(view.top, 0) + 14;
    const Bm = Math.min(view.bottom, STAGE_H);
    hudTop(ctx, view, time, { score: this.score, right: `Lượt đào: ${this.digsLeft}`, rightSub: `Máy dò còn ${this.scansLeft}/${SCANS}` });
    // vạch lượt đào còn lại
    const total = this.cfg.digs;
    for (let i = 0; i < total; i++) {
      const px = R - 12 - i * 10;
      roundRectPath(ctx, px - 7, T + 68, 7, 12, 3);
      const on = i < this.digsLeft;
      ink(ctx, on ? (this.digsLeft <= 3 ? K.red : K.goldLight) : "rgba(64,38,44,0.55)", 1.8);
    }
    if (this.digPulse > 0) {
      ctx.globalAlpha = this.digPulse;
      roundRectPath(ctx, R - 190, T, 190, 62, 18);
      ctx.strokeStyle = K.goldLight;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // bảng thành quả: rương chính, kho báu nhỏ, cổ vật
    const cx = STAGE_W / 2;
    darkPanel(ctx, cx - 150, T, 300, 62, 18);
    ctx.globalAlpha = this.foundChest ? 1 : 0.4;
    drawItem(ctx, "chest", cx - 108, T + 48, 0.8, 0, time);
    ctx.globalAlpha = 1;
    if (this.foundChest) sparkle(ctx, cx - 86, T + 26, 7 + Math.sin(time * 5) * 1.5, "#fff6c8", time * 1.4);
    label(ctx, this.foundChest ? "Đã thấy!" : "Rương chính", cx - 108, T + 12, { size: 11, color: this.foundChest ? K.goldLight : "#f3dcc0", lw: 0, weight: 700 });
    ctx.globalAlpha = this.foundSmall ? 1 : 0.4;
    drawItem(ctx, "coins", cx - 14, T + 46, 0.8, 1, time);
    ctx.globalAlpha = 1;
    label(ctx, `×${this.foundSmall}`, cx + 18, T + 38, { size: 20, align: "left" });
    label(ctx, "Kho báu nhỏ", cx + 2, T + 12, { size: 11, color: "#f3dcc0", lw: 0, weight: 700 });
    ctx.globalAlpha = this.foundRelics ? 1 : 0.4;
    drawItem(ctx, "relic", cx + 86, T + 48, 0.72, 1, time);
    ctx.globalAlpha = 1;
    label(ctx, `×${this.foundRelics}`, cx + 108, T + 38, { size: 20, align: "left" });
    label(ctx, "Cổ vật", cx + 100, T + 12, { size: 11, color: "#f3dcc0", lw: 0, weight: 700 });

    // chú thích phép đo (luôn hiện)
    darkPanel(ctx, L, Bm - 92, 452, 76, 16);
    label(ctx, "2", L + 26, Bm - 70, { size: 24, color: NUM_COLORS[2] });
    label(ctx, "Số bước (đi chéo cũng là 1 bước) tới kho báu chưa tìm gần nhất", L + 48, Bm - 70, { size: 13, align: "left", weight: 700, lw: 3 });
    drawSkull(ctx, L + 26, Bm - 40, 9, "#fff6e0");
    label(ctx, "Số bẫy còn ẩn ở 8 ô xung quanh · Trỏ vào số để xem các ô ứng với nó", L + 48, Bm - 37, { size: 13, align: "left", weight: 700, lw: 3 });

    // máy dò + dừng
    const px = R - 348;
    darkPanel(ctx, px, Bm - 92, 348, 76, 16);
    if (this.scanArmed) {
      roundRectPath(ctx, px + 4, Bm - 88, 340, 34, 12);
      ctx.fillStyle = alpha("#58e6d4", 0.25 + 0.15 * Math.sin(time * 8));
      ctx.fill();
    }
    let kx = px + 14 + keycap(ctx, px + 14, Bm - 71, "E", 24) + 8;
    label(ctx, this.scanArmed ? "ĐANG BẬT: bấm ô làm tâm vùng 3×3" : this.scansLeft > 0 ? `Máy dò (còn ${this.scansLeft}): đếm kho báu vùng 3×3` : "Máy dò đã hết", kx, Bm - 70, {
      size: 13, align: "left", weight: 700, lw: 3, color: this.scanArmed ? "#9ff5e6" : this.scansLeft > 0 ? K.cream : "#b9a8a0",
    });
    const hot = this.foundChest && !this.reason;
    kx = px + 14 + keycap(ctx, px + 14, Bm - 38, "Space", 24) + 8;
    label(ctx, hot ? `Dừng: +${Math.round(DIG_SCORE.left * this.mult)} điểm mỗi lượt thừa` : "Dừng và nhận thưởng", kx, Bm - 37, {
      size: 13, align: "left", weight: 700, lw: 3, color: hot ? (Math.sin(time * 6) > 0 ? K.goldLight : K.cream) : K.cream,
    });

    if (this.t < 9 && !this.reason) {
      ctx.globalAlpha = clamp01((9 - this.t) / 1.2);
      hints(ctx, (L + 452 + px) / 2, Bm - 30, [["Chuột trái", "Đào"], ["Chuột phải", "Cờ"]], 22);
      ctx.globalAlpha = 1;
    }
    if (this.confirmT > 0) {
      const w = 560;
      darkPanel(ctx, cx - w / 2, 108, w, 50, 16);
      label(ctx, `Chưa tìm thấy rương chính! Bấm Space lần nữa để dừng (${Math.ceil(this.confirmT)})`, cx, 134, { size: 18, color: "#ffd9a0" });
    } else if (this.scanArmed) {
      label(ctx, "MÁY DÒ: chọn ô làm tâm vùng 3×3 (E để tắt)", cx, 124, { size: 20, color: "#9ff5e6" });
    } else if (!this.reason && this.idleT > DIG_IDLE - 15) {
      label(ctx, `Còn đó không? Tự thu dọn sau ${Math.ceil(DIG_IDLE - this.idleT)} giây…`, cx, 124, { size: 20, color: "#ffd9a0" });
    }
    if (this.scanFlash > 0) {
      ctx.fillStyle = alpha("#58e6d4", this.scanFlash * 0.12);
      ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    }
    banner(ctx, this.bannerText, this.bannerT / (this.reason ? END_DUR : 2), {
      color: this.reason && !this.foundChest ? K.cream : K.goldLight, size: 64, sub: this.bannerSub || undefined, y: STAGE_H * 0.36,
    });
  }
}

/* ------------------------------ hình vẽ đạo cụ ----------------------------- */

/** Đầu lâu nhỏ báo bẫy. */
function drawSkull(ctx: Ctx, x: number, y: number, r: number, color = "#fff6e0") {
  roundRectPath(ctx, x - r * 0.52, y + r * 0.3, r * 1.04, r * 0.78, r * 0.22);
  ink(ctx, color, Math.max(1.6, r * 0.2));
  ctx.beginPath();
  ctx.arc(x, y - r * 0.1, r, 0, TAU);
  ink(ctx, color, Math.max(1.6, r * 0.2));
  ctx.fillStyle = OUTLINE;
  ellipsePath(ctx, x - r * 0.38, y - r * 0.05, r * 0.26, r * 0.32);
  ctx.fill();
  ellipsePath(ctx, x + r * 0.38, y - r * 0.05, r * 0.26, r * 0.32);
  ctx.fill();
  ctx.fillRect(x - r * 0.07, y + r * 0.34, r * 0.14, r * 0.3);
}

/** Cờ đuôi nheo cắm xuống ô nghi ngờ. */
function drawFlag(ctx: Ctx, x: number, y: number, s: number, t: number, time: number) {
  const pop = t < 0.3 ? ease.outBack(clamp01(t / 0.3)) : 1;
  const wob = t < 0.6 ? Math.sin(t * 30) * 0.2 * (1 - t / 0.6) : Math.sin(time * 3) * 0.04;
  ctx.save();
  ctx.translate(x, y + 4 * s);
  ctx.rotate(wob);
  ctx.scale(pop, pop);
  ctx.fillStyle = "rgba(60,30,40,0.25)";
  ellipsePath(ctx, 0, 0, 9 * s, 3.5 * s);
  ctx.fill();
  roundRectPath(ctx, -2 * s, -40 * s, 4 * s, 40 * s, 2 * s);
  ink(ctx, "#f6e6c6", 2);
  const w = Math.sin(time * 6) * 3 * s;
  ctx.beginPath();
  ctx.moveTo(2 * s, -40 * s);
  ctx.quadraticCurveTo(14 * s, -38 * s + w, 26 * s, -31 * s);
  ctx.quadraticCurveTo(14 * s, -27 * s + w, 2 * s, -22 * s);
  ctx.closePath();
  ink(ctx, "#ff6b6b", 2.2);
  ctx.restore();
}

/** Bẫy đã sập: hố cháy sém, gai xương và khói. */
function drawTrap(ctx: Ctx, x: number, y: number, s: number, t: number, time: number) {
  ctx.fillStyle = "rgba(30,14,20,0.55)";
  ellipsePath(ctx, x, y - 2 * s, 30 * s, 11 * s);
  ctx.fill();
  const up = ease.outBack(clamp01((t - 0.05) / 0.25));
  for (const [dx, h] of [[-17, 15], [-6, 22], [6, 19], [17, 13]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + (dx - 5) * s, y);
    ctx.lineTo(x + dx * s, y - h * s * up);
    ctx.lineTo(x + (dx + 5) * s, y);
    ctx.closePath();
    ink(ctx, "#f1e6d2", 2);
  }
  if (t < 5) {
    ctx.fillStyle = `rgba(150,136,150,${0.3 * (1 - t / 5)})`;
    for (let i = 0; i < 3; i++) {
      const u = (time * 0.5 + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(x + Math.sin(i * 2 + time) * 8 * s, y - 16 * s - u * 34 * s, (6 + u * 9) * s, 0, TAU);
      ctx.fill();
    }
  }
}

/**
 * Vẽ một món nằm trong hố. (x, y) là giữa đáy món đồ; `open` 0..1 là độ bật nắp
 * rương / độ toả sáng.
 */
function drawItem(ctx: Ctx, kind: DigKind, x: number, y: number, s: number, open: number, time: number) {
  if (kind === "chest") {
    const w = 46 * s;
    const h = 24 * s;
    if (open > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, y - h, 74 * s * open, "#ffe58a", 0.7 * open);
      ctx.fillStyle = alpha("#fff3b0", 0.16 * open);
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i - 2.5) * 0.34 + Math.sin(time * 0.9 + i) * 0.05;
        const len = (78 + Math.sin(time * 2 + i * 1.7) * 10) * s * open;
        ctx.beginPath();
        ctx.moveTo(x, y - h);
        ctx.lineTo(x + Math.cos(a - 0.07) * len, y - h + Math.sin(a - 0.07) * len);
        ctx.lineTo(x + Math.cos(a + 0.07) * len, y - h + Math.sin(a + 0.07) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // nắp bật ra sau, xoay quanh bản lề bên trái
    ctx.save();
    ctx.translate(x - w / 2, y - h);
    ctx.rotate(-open * 1.05);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -6 * s);
    ctx.quadraticCurveTo(w / 2, -20 * s, w, -6 * s);
    ctx.lineTo(w, 0);
    ctx.closePath();
    ink(ctx, "#c98548", 2.6);
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(w * 0.44, -13 * s, w * 0.12, 13 * s);
    ctx.restore();
    roundRectPath(ctx, x - w / 2, y - h, w, h, 4 * s);
    ink(ctx, "#b06a38", 2.6);
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(x - w / 2 + 5 * s, y - h + 1.5, 5 * s, h - 3);
    ctx.fillRect(x + w / 2 - 10 * s, y - h + 1.5, 5 * s, h - 3);
    if (open > 0.3) {
      ellipsePath(ctx, x, y - h, w * 0.4, 5 * s);
      ink(ctx, "#ffe58a", 2);
      for (let i = 0; i < 3; i++) {
        const tw = Math.sin(time * 4 + i * 2.1);
        if (tw > 0) sparkle(ctx, x + (i - 1) * 13 * s, y - h - 8 * s - i * 4 * s, 7 * s * tw, "#ffffff", time);
      }
    } else {
      roundRectPath(ctx, x - 5 * s, y - h - 3 * s, 10 * s, 11 * s, 3 * s);
      ink(ctx, "#f2c14e", 2);
    }
  } else if (kind === "coins") {
    for (const [dx, k] of [[-11, 2], [11, 3], [0, 4]] as const) {
      for (let j = 0; j < k; j++) {
        ellipsePath(ctx, x + dx * s, y - 3 * s - j * 4.4 * s + (dx === 0 ? 3 * s : 0), 10 * s, 4.6 * s);
        ink(ctx, j === k - 1 ? "#ffe58a" : "#f2c14e", 1.8);
      }
    }
    const tw = Math.sin(time * 3.4);
    if (tw > 0) sparkle(ctx, x + 6 * s, y - 24 * s, 8 * s * tw, "#ffffff", time);
  } else if (kind === "herbs") {
    ctx.beginPath();
    ctx.moveTo(x - 9 * s, y - 20 * s);
    ctx.quadraticCurveTo(x - 20 * s, y - 2 * s, x - 10 * s, y);
    ctx.lineTo(x + 10 * s, y);
    ctx.quadraticCurveTo(x + 20 * s, y - 2 * s, x + 9 * s, y - 20 * s);
    ctx.closePath();
    ink(ctx, "#d9b47a", 2.4);
    roundRectPath(ctx, x - 10 * s, y - 23 * s, 20 * s, 5 * s, 2 * s);
    ink(ctx, "#a8703f", 2);
    for (const [a, len] of [[-0.7, 15], [0, 19], [0.7, 15]] as const) {
      ctx.save();
      ctx.translate(x, y - 22 * s);
      ctx.rotate(a + Math.sin(time * 2 + a) * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, (-len * s) / 2, 5 * s, (len * s) / 2, 0, 0, TAU);
      ink(ctx, a === 0 ? "#8fd06c" : "#6fc46a", 2);
      ctx.restore();
    }
  } else if (kind === "tablet") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y - 16 * s, 34 * s, "#9db4e8", 0.35 + 0.15 * Math.sin(time * 3));
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.12);
    roundRectPath(ctx, -13 * s, -32 * s, 26 * s, 32 * s, 6 * s);
    ink(ctx, "#9db4e8", 2.4);
    ctx.strokeStyle = "#f0f6ff";
    ctx.lineWidth = 2.2 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-5 * s, -25 * s);
    ctx.lineTo(5 * s, -17 * s);
    ctx.lineTo(-5 * s, -9 * s);
    ctx.moveTo(0, -27 * s);
    ctx.lineTo(0, -6 * s);
    ctx.stroke();
    ctx.restore();
  } else if (kind === "relic") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y - 18 * s, 46 * s, "#c79bff", 0.45 + 0.2 * Math.sin(time * 2.6));
    ctx.restore();
    // bình cổ hai quai
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 5 * s;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + d * 11 * s, y - 22 * s, 6 * s, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "#e8b45a";
    ctx.lineWidth = 2.2 * s;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + d * 11 * s, y - 22 * s, 6 * s, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 6 * s, y - 34 * s);
    ctx.lineTo(x + 6 * s, y - 34 * s);
    ctx.lineTo(x + 5 * s, y - 27 * s);
    ctx.quadraticCurveTo(x + 17 * s, y - 16 * s, x + 7 * s, y);
    ctx.lineTo(x - 7 * s, y);
    ctx.quadraticCurveTo(x - 17 * s, y - 16 * s, x - 5 * s, y - 27 * s);
    ctx.closePath();
    ink(ctx, "#e8b45a", 2.4);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#8a5ad0";
    ctx.fillRect(x - 20 * s, y - 19 * s, 40 * s, 6 * s);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(x - 9 * s, y - 30 * s, 4 * s, 26 * s);
    ctx.restore();
    const tw = Math.sin(time * 3 + 1);
    if (tw > 0) sparkle(ctx, x + 12 * s, y - 34 * s, 7 * s * tw, "#ffffff", time);
  }
}

export const create: MiniFactory = (env) => new DigGame(env);
