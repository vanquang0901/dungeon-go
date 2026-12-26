/**
 * Đập Slime (Group B): slime chui lên từ chín cái hang, đập bằng chuột hoặc
 * phím theo vị trí. 45 giây đầu là hỗn chiến, 15 giây cuối Vua Slime xuất hiện.
 *
 * Luật điểm: xanh 10, vàng 50, mũ sắt 5 + 25 (hai nhát), gai đỏ −30 và mất
 * chuỗi. Điểm nhân với hệ số chuỗi (x1..x5, cứ 5 nhát trúng liên tiếp tăng 1).
 */

import { clamp, clamp01, ease, lerp } from "../core/math";
import { type Ctx, darken, ellipsePath, ink, lighten, OUTLINE, roundRectPath } from "../render/draw";
import {
  banner, comboMult, drawBlob, drawHero, hints, hudTop, K, keycap, label, meter, MiniFx, paintClouds, paintHills,
  paintMotes, paintSky, paintSun, paintTreeline, paintTufts, paintVignette, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

type SlimeKind = "green" | "gold" | "red" | "helmet";

interface Slime {
  kind: SlimeKind;
  /** rise → up → sink, hoặc squash sau khi bị đập. */
  state: "rise" | "up" | "sink" | "squash";
  t: number;
  /** Thời gian ở trên mặt đất. */
  stay: number;
  hp: number;
  flash: number;
}

interface Hole {
  x: number;
  y: number;
  s: number;
  slime: Slime | null;
  /** Hang vừa bị đập hụt: rung nhẹ. */
  bump: number;
}

const DURATION = 60;
const KING_AT = 45;
const KEYS = ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyX", "KeyC"];
const KEY_LABEL = ["Q", "W", "E", "A", "S", "D", "Z", "X", "C"];
const COLOR: Record<SlimeKind, string> = { green: "#8fe08a", gold: "#ffd34d", red: "#ff6b6b", helmet: "#8fc7ff" };
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/** Thông số theo độ khó: [khoảng cách sinh đầu→cuối, thời gian ló đầu→cuối, tỉ lệ đỏ, tối đa cùng lúc, máu vua]. */
const TIERS = [
  { gap: [0.82, 0.5], stay: [1.3, 0.95], red: 0.12, max: 3, king: 22 },
  { gap: [0.68, 0.4], stay: [1.1, 0.78], red: 0.18, max: 4, king: 30 },
  { gap: [0.56, 0.32], stay: [0.94, 0.64], red: 0.24, max: 5, king: 38 },
];

export class SlimeGame implements MiniGame {
  done = false;
  score = 0;
  combo = 0;
  bestCombo = 0;
  hits = 0;
  misses = 0;
  redHits = 0;
  smashed = 0;
  t = 0;
  holes: Hole[] = [];
  kingHp = 0;
  kingMax = 0;
  kingHole = -1;
  kingT = 0;
  kingFlash = 0;
  kingDead = false;
  kingShown = false;
  private spawnT = 0.6;
  private fx = new MiniFx();
  private swing = new Swing(0.2);
  private mallet = { x: STAGE_W / 2, y: 400, t: 1 };
  private endT = 0;
  private bannerT = 9;
  private bannerText = "";
  private cfg: (typeof TIERS)[number];
  private lastInp: MiniInput | null = null;

  constructor(private env: MiniEnv) {
    this.cfg = TIERS[clamp(env.tier, 0, 2)];
    const xs = [400, 640, 880];
    const rows = [
      { y: 318, s: 0.8, spread: 0.84 },
      { y: 446, s: 0.92, spread: 0.94 },
      { y: 592, s: 1.06, spread: 1.06 },
    ];
    for (const r of rows) for (const x of xs) this.holes.push({ x: 640 + (x - 640) * r.spread, y: r.y, s: r.s, slime: null, bump: 0 });
    this.kingMax = this.cfg.king;
    this.kingHp = this.kingMax;
  }

  get timeLeft() {
    return Math.max(0, DURATION - this.t);
  }

  get mult() {
    return comboMult(this.combo);
  }

  /* -------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.lastInp = inp;
    this.fx.update(dt);
    this.swing.update(dt);
    this.mallet.t = Math.min(1, this.mallet.t + dt / 0.16);
    this.bannerT += dt;
    this.kingFlash = Math.max(0, this.kingFlash - dt * 5);
    for (const h of this.holes) h.bump = Math.max(0, h.bump - dt * 4);
    if (this.endT > 0) {
      this.endT -= dt;
      this.stepSlimes(dt);
      if (this.endT <= 0) this.done = true;
      return;
    }
    this.t += dt;
    this.stepSlimes(dt);

    const kingPhase = this.t >= KING_AT && !this.kingDead;
    if (kingPhase && !this.kingShown) {
      this.kingShown = true;
      this.bannerT = 0;
      this.bannerText = "VUA SLIME!";
      this.env.sfx("bossRoar", 0.7);
      this.fx.shake(10, 0.5);
      // dọn sân cho vua
      for (const h of this.holes) {
        if (h.slime && h.slime.state !== "squash") {
          h.slime.state = "sink";
          h.slime.t = 0;
        }
      }
      this.kingT = 0;
      this.kingHole = 4;
    }
    if (kingPhase) this.stepKing(dt);

    // sinh slime thường
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      const u = clamp01(this.t / KING_AT);
      this.spawnT = lerp(this.cfg.gap[0], this.cfg.gap[1], u) * this.env.rng.range(0.75, 1.25) * (kingPhase ? 1.5 : 1);
      this.spawn(kingPhase);
    }

    // input: chuột hoặc phím theo vị trí
    let target = -1;
    if (inp.downP) target = this.holeAt(inp.mx, inp.my);
    for (const code of inp.pressed) {
      const i = KEYS.indexOf(code);
      if (i >= 0) target = i;
    }
    if (inp.downP && target < 0) {
      // bấm ra ngoài sân: chỉ vung búa, không phạt
      this.mallet = { x: inp.mx, y: inp.my, t: 0 };
    }
    if (target >= 0) this.smash(target);

    if (this.t >= DURATION) this.finish(false);
  }

  private stepSlimes(dt: number) {
    for (const h of this.holes) {
      const s = h.slime;
      if (!s) continue;
      s.t += dt;
      s.flash = Math.max(0, s.flash - dt * 6);
      if (s.state === "rise" && s.t >= 0.15) {
        s.state = "up";
        s.t = 0;
      } else if (s.state === "up" && s.t >= s.stay) {
        s.state = "sink";
        s.t = 0;
      } else if (s.state === "sink" && s.t >= 0.18) h.slime = null;
      else if (s.state === "squash" && s.t >= 0.34) h.slime = null;
    }
  }

  private spawn(kingPhase: boolean) {
    const free = this.holes.map((h, i) => (h.slime || i === this.kingHole ? -1 : i)).filter((i) => i >= 0);
    const up = this.holes.filter((h) => h.slime).length;
    if (!free.length || up >= this.cfg.max) return;
    const rng = this.env.rng;
    const i = rng.pick(free);
    const u = clamp01(this.t / KING_AT);
    const r = rng.next();
    let kind: SlimeKind = "green";
    const red = this.cfg.red * (kingPhase ? 1.6 : 0.6 + 0.6 * u);
    if (r < red) kind = "red";
    else if (r < red + 0.09) kind = "gold";
    else if (r < red + 0.09 + 0.1 + 0.08 * u && this.t > 8) kind = "helmet";
    const base = lerp(this.cfg.stay[0], this.cfg.stay[1], u);
    const stay = kind === "gold" ? base * 0.6 : kind === "helmet" ? base * 1.55 : kind === "red" ? base * 1.15 : base;
    this.holes[i].slime = { kind, state: "rise", t: 0, stay, hp: kind === "helmet" ? 2 : 1, flash: 0 };
    if (kind === "gold") this.env.sfx("pop", 0.5);
  }

  private stepKing(dt: number) {
    this.kingT += dt;
    // vua đổi hang nhanh dần khi mất máu
    const hold = lerp(0.95, 1.9, this.kingHp / this.kingMax);
    if (this.kingT >= hold) {
      const opts = this.holes.map((h, i) => (i !== this.kingHole && !h.slime ? i : -1)).filter((i) => i >= 0);
      if (opts.length) {
        this.kingHole = this.env.rng.pick(opts);
        this.kingT = 0;
        this.env.sfx("spawn", 0.5);
      }
    }
  }

  holeAt(x: number, y: number) {
    let best = -1;
    let bd = 1e9;
    this.holes.forEach((h, i) => {
      const dx = (x - h.x) / (112 * h.s);
      const dy = (y - (h.y - 44 * h.s)) / (104 * h.s);
      const d = dx * dx + dy * dy;
      if (d < 1 && d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private add(points: number, x: number, y: number, color: string) {
    this.score = Math.max(0, this.score + points);
    this.fx.text(x, y - 90, `${points > 0 ? "+" : ""}${points}`, color, points >= 100 ? 36 : 28);
  }

  private hitOk(x: number, y: number) {
    this.combo += 1;
    this.hits += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.env.note(SCALE[Math.min(SCALE.length - 1, Math.floor(this.combo / 2))] - 5, 0.12, 0.1);
    if (this.combo > 0 && this.combo % 5 === 0 && this.mult <= 5) {
      this.fx.text(x, y - 150, `CHUỖI x${this.mult}!`, K.goldLight, 30, 1);
      this.fx.ring(x, y - 40, K.goldLight, 20, 130, 0.45, 5);
    }
  }

  private breakCombo() {
    this.combo = 0;
  }

  /** Đập vào hang `i`. */
  smash(i: number) {
    if (this.endT > 0 || this.done) return;
    const h = this.holes[i];
    const x = h.x;
    const y = h.y;
    this.mallet = { x, y: y - 46 * h.s, t: 0 };
    this.swing.start();
    // vua slime
    if (i === this.kingHole && this.t >= KING_AT && !this.kingDead) {
      this.kingHp -= 1;
      this.kingFlash = 1;
      this.hitOk(x, y);
      this.add(15 * this.mult, x, y - 40, "#ffd34d");
      this.env.sfx("hitHeavy", 0.8);
      this.fx.burst(x, y - 70, { n: 9, kind: "drop", color: ["#ffd34d", "#fff0a8"], speed: 320, gravity: 900, r: 8 });
      this.fx.shake(6, 0.14);
      if (this.kingHp <= 0) {
        this.kingDead = true;
        this.kingHole = -1;
        const bonus = 500 + Math.round(this.timeLeft * 20);
        this.add(bonus, x, y - 120, K.goldLight);
        this.env.sfx("bossDie");
        this.fx.burst(x, y - 70, { n: 46, kind: "drop", color: ["#ffd34d", "#fff0a8", "#ffb347"], speed: 620, gravity: 900, r: 11, life: 1 });
        this.fx.burst(x, y - 70, { n: 22, kind: "star", color: ["#fff0a8", "#ffffff"], speed: 420, gravity: 300, r: 10, life: 1.1 });
        this.fx.flash("#fff3b0", 0.5);
        this.fx.shake(16, 0.6);
        this.bannerT = 0;
        this.bannerText = "HẠ GỤC VUA SLIME!";
        this.finish(true);
      }
      return;
    }
    const s = h.slime;
    if (!s || s.state === "squash" || (s.state === "sink" && s.t > 0.09)) {
      this.misses += 1;
      this.breakCombo();
      h.bump = 1;
      this.env.sfx("thud", 0.5);
      this.fx.burst(x, y - 14, { n: 6, kind: "smoke", color: "#c9a57a", speed: 120, gravity: -40, r: 9, life: 0.5 });
      return;
    }
    if (s.kind === "red") {
      this.redHits += 1;
      this.breakCombo();
      this.add(-30, x, y, K.red);
      s.state = "squash";
      s.t = 0;
      this.env.sfx("hurt", 0.8);
      this.fx.burst(x, y - 50, { n: 10, kind: "chip", color: ["#ff6b6b", "#7a2b3a"], speed: 300, gravity: 800, r: 7 });
      this.fx.flash("#ff5a5a", 0.22);
      this.fx.shake(12, 0.3);
      return;
    }
    s.hp -= 1;
    s.flash = 1;
    if (s.hp > 0) {
      // mũ sắt văng ra, slime choáng ở lại lâu hơn một chút
      this.hitOk(x, y);
      this.add(5 * this.mult, x, y, "#cfd8e6");
      s.stay = Math.max(s.stay, s.t + 0.75);
      this.env.sfx("clink", 0.8);
      this.fx.burst(x, y - 96 * h.s, { n: 1, kind: "chip", color: "#aab4c8", speed: 420, angle: -Math.PI / 2 + 0.6, spread: 0.4, gravity: 1300, r: 16, life: 0.9 });
      return;
    }
    this.hitOk(x, y);
    this.smashed += 1;
    const pts = s.kind === "gold" ? 50 : s.kind === "helmet" ? 25 : 10;
    this.add(pts * this.mult, x, y, s.kind === "gold" ? K.goldLight : K.cream);
    s.state = "squash";
    s.t = 0;
    const c = COLOR[s.kind];
    this.fx.burst(x, y - 46 * h.s, { n: s.kind === "gold" ? 16 : 9, kind: "drop", color: [c, lighten(c, 0.4)], speed: 300, gravity: 900, r: 7 });
    this.fx.ring(x, y - 20, "#ffffff", 16, 86 * h.s, 0.26, 5);
    this.fx.shake(s.kind === "gold" ? 6 : 3, 0.12);
    if (s.kind === "gold") {
      this.env.sfx("coin", 0.9);
      this.fx.burst(x, y - 60, { n: 8, kind: "star", color: ["#fff0a8", "#ffd34d"], speed: 300, gravity: 500, r: 8, life: 0.8 });
    } else this.env.sfx("hit", 0.7);
  }

  private finish(kingDown: boolean) {
    if (this.endT > 0) return;
    this.endT = kingDown ? 1.6 : 1.1;
    if (!kingDown) {
      this.bannerT = 0;
      this.bannerText = "HẾT GIỜ!";
      this.env.sfx("waveClear", 0.7);
    }
  }

  outcome(): MiniOutcome {
    const total = this.hits + this.misses + this.redHits;
    return {
      score: Math.round(this.score),
      success: this.kingDead,
      stats: [
        { label: "Slime đã đập", value: String(this.smashed) },
        { label: "Chuỗi dài nhất", value: String(this.bestCombo) },
        { label: "Độ chính xác", value: total ? `${Math.round((this.hits / total) * 100)}%` : "—" },
        { label: "Vua Slime", value: this.kingDead ? "Đã hạ" : this.kingShown ? `Còn ${this.kingHp} máu` : "Chưa gặp" },
      ],
      events: [{ type: "slime", n: this.smashed + (this.kingDead ? 1 : 0) }],
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);

    // vẽ theo hàng từ xa tới gần để slime hàng trước che hàng sau
    for (let i = 0; i < this.holes.length; i++) {
      const h = this.holes[i];
      this.drawHoleBack(ctx, h);
      const isKing = i === this.kingHole && this.t >= KING_AT && !this.kingDead;
      if (isKing) this.drawKing(ctx, h, time);
      else if (h.slime) this.drawSlime(ctx, h, h.slime, time);
      this.drawHoleFront(ctx, h, i);
    }

    // người chơi đứng góc trái cổ vũ, vung búa theo mỗi nhát đập
    drawHero(ctx, this.env, view.left + 150, 668, {
      scale: 2.5, angle: 0.5, time, tool: "hammer",
      anim: this.swing.active ? "chop" : "idle", u: this.swing.u,
      face: this.combo >= 10 ? "happy" : undefined,
    });

    fx.draw(ctx);
    this.drawMallet(ctx);
    ctx.restore();

    // HUD
    hudTop(ctx, view, time, {
      score: this.score, timeLeft: this.timeLeft, timeTotal: DURATION, combo: this.combo, mult: this.mult,
    });
    if (this.kingShown && !this.kingDead) {
      const w = 420;
      label(ctx, "VUA SLIME", STAGE_W / 2, 104, { size: 18, color: "#ffd34d" });
      meter(ctx, STAGE_W / 2 - w / 2, 118, w, 16, this.kingHp / this.kingMax, { color: "#ffd34d" });
    } else if (!this.kingShown && this.t > KING_AT - 6 && this.t < KING_AT) {
      label(ctx, `Vua Slime tới sau ${Math.ceil(KING_AT - this.t)}…`, STAGE_W / 2, 110, { size: 20, color: "#ffd34d" });
    }
    if (this.t < 7) {
      ctx.globalAlpha = clamp01((7 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 30, [["Chuột", "Đập"], ["Q…C", "Đập theo ô"]]);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / 1.4, { color: this.kingDead ? K.goldLight : this.bannerText === "HẾT GIỜ!" ? K.cream : "#ffd34d" });
    paintVignette(ctx, view, 0.28);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    paintSky(ctx, view, [[0, "#8fd3f0"], [0.55, "#cfeeda"], [1, "#f6f1c8"]], view.top, 300);
    paintSun(ctx, 1040, 96, 46);
    paintClouds(ctx, view, time, { y: 70, n: 5, speed: 9, alpha: 0.9, band: 90 });
    paintHills(ctx, view, { baseY: 210, amp: 34, color: "#a9dba0", seed: 3, wave: 320 });
    paintTreeline(ctx, view, { baseY: 232, color: "#6fbf7a", light: "#8fd690", seed: 5, size: 64, pines: 0.3 });
    paintHills(ctx, view, { baseY: 244, amp: 10, color: "#9bd67a", seed: 9, wave: 420, top: "#b8e68c" });
    // nền chuồng: thảm cỏ sáng hơn, viền bo
    const g = ctx.createLinearGradient(0, 250, 0, STAGE_H);
    g.addColorStop(0, "#a4dc7c");
    g.addColorStop(1, "#7cc46a");
    ctx.fillStyle = g;
    ctx.fillRect(view.left, 250, view.right - view.left, view.bottom - 250);
    paintTufts(ctx, view, { y0: 262, y1: view.bottom, n: 70, seed: 11, color: "#6fb85c", light: "#c2ec9a" });
    // sân đất bo tròn nơi có hang
    ctx.beginPath();
    ctx.moveTo(250, 282);
    ctx.quadraticCurveTo(640, 236, 1030, 282);
    ctx.quadraticCurveTo(1150, 470, 1090, 668);
    ctx.quadraticCurveTo(640, 716, 190, 668);
    ctx.quadraticCurveTo(130, 470, 250, 282);
    ctx.closePath();
    ink(ctx, "#e8c98a", 5);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ellipsePath(ctx, 640, 330, 380, 60);
    ctx.fill();
    ctx.fillStyle = "rgba(150,100,60,0.12)";
    for (let i = 0; i < 26; i++) {
      const px = 220 + ((i * 197) % 840);
      const py = 300 + ((i * 131) % 360);
      ellipsePath(ctx, px, py, 9 + (i % 4) * 3, 4);
      ctx.fill();
    }
    ctx.restore();
    // hàng rào phía sau
    for (let x = 268; x <= 1012; x += 62) {
      const y = 268 - Math.sin(((x - 268) / 744) * Math.PI) * 20;
      roundRectPath(ctx, x - 9, y - 46, 18, 56, 6);
      ink(ctx, "#f3dcae", 3.4);
    }
    ctx.lineCap = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = OUTLINE;
    ctx.beginPath();
    ctx.moveTo(262, 250);
    ctx.quadraticCurveTo(640, 204, 1018, 250);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#f3dcae";
    ctx.stroke();
    paintMotes(ctx, view, time, 14, "#fffbe0", 4);
  }

  private drawHoleBack(ctx: Ctx, h: Hole) {
    const w = 96 * h.s;
    const hh = 30 * h.s;
    // gờ đất phía sau
    ellipsePath(ctx, h.x, h.y - 4 * h.s, w + 14 * h.s, hh + 10 * h.s);
    ink(ctx, "#c99a62", 4);
    ellipsePath(ctx, h.x, h.y, w, hh);
    ctx.fillStyle = "#4a2b29";
    ctx.fill();
    ellipsePath(ctx, h.x, h.y + 6 * h.s, w * 0.86, hh * 0.72);
    ctx.fillStyle = "#2f1a22";
    ctx.fill();
  }

  private drawHoleFront(ctx: Ctx, h: Hole, i: number) {
    const w = 96 * h.s;
    const hh = 30 * h.s;
    const b = h.bump * 4;
    // nửa gờ đất phía trước che chân slime
    ctx.beginPath();
    ctx.ellipse(h.x, h.y + b, w + 14 * h.s, hh + 10 * h.s, 0, 0.04, Math.PI - 0.04);
    ctx.ellipse(h.x, h.y + b, w, hh, 0, Math.PI, 0, true);
    ctx.closePath();
    ink(ctx, "#d9ad72", 4);
    ctx.beginPath();
    ctx.ellipse(h.x, h.y + b + 2, w + 6 * h.s, hh + 4 * h.s, 0, 0.5, Math.PI - 0.5);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 4 * h.s;
    ctx.stroke();
    // phím tắt của ô
    ctx.globalAlpha = 0.9;
    keycap(ctx, h.x - 13 * h.s, h.y + (hh + 26 * h.s), KEY_LABEL[i], 24 * h.s);
    ctx.globalAlpha = 1;
  }

  /** Slime nhô lên từ trong hang: vẽ trong vùng cắt phía trên miệng hang. */
  private withClip(ctx: Ctx, h: Hole, fn: () => void) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(h.x - 200 * h.s, h.y - 420 * h.s, 400 * h.s, 420 * h.s);
    ctx.ellipse(h.x, h.y, 96 * h.s, 30 * h.s, 0, 0, Math.PI);
    ctx.clip();
    fn();
    ctx.restore();
  }

  private drawSlime(ctx: Ctx, h: Hole, s: Slime, time: number) {
    const r = 56 * h.s;
    let up = 1;
    let squash = 1;
    if (s.state === "rise") up = ease.outBack(clamp01(s.t / 0.15));
    else if (s.state === "sink") up = 1 - clamp01(s.t / 0.18);
    else if (s.state === "squash") {
      squash = lerp(0.34, 0.2, clamp01(s.t / 0.34));
      up = 1;
    } else squash = 1 + Math.sin(s.t * 9) * 0.05;
    const y = h.y + 8 * h.s + (1 - up) * r * 1.9;
    this.withClip(ctx, h, () => {
      if (s.state === "squash") ctx.globalAlpha = 1 - clamp01((s.t - 0.2) / 0.14);
      // sắp lặn thì nhấp nháy báo trước
      const warn = s.state === "up" && s.stay - s.t < 0.3 ? 0.25 + 0.25 * Math.sin(time * 40) : 0;
      drawBlob(ctx, h.x, y, {
        r, color: COLOR[s.kind], squash, time: time + h.x,
        face: s.state === "squash" ? "dizzy" : s.kind === "red" ? "angry" : s.kind === "gold" ? "happy" : s.hp === 1 && s.kind === "helmet" ? "scared" : "normal",
        deco: s.kind === "red" ? "spikes" : s.kind === "helmet" && s.hp > 1 ? "helmet" : s.kind === "gold" ? "halo" : "none",
        flash: Math.max(s.flash, warn),
      });
      ctx.globalAlpha = 1;
    });
  }

  private drawKing(ctx: Ctx, h: Hole, time: number) {
    const r = 84 * h.s;
    const up = ease.outBack(clamp01(this.kingT / 0.2));
    const y = h.y + 8 * h.s + (1 - up) * r * 1.9;
    this.withClip(ctx, h, () => {
      drawBlob(ctx, h.x, y, {
        r, color: "#ffc93d", squash: 1 + Math.sin(time * 7) * 0.05 - this.kingFlash * 0.18, time,
        face: this.kingHp < this.kingMax * 0.35 ? "scared" : "angry", deco: "crown", flash: this.kingFlash * 0.8,
      });
    });
  }

  private drawMallet(ctx: Ctx) {
    const inp = this.lastInp;
    const m = this.mallet;
    const hitting = m.t < 1;
    const x = hitting ? m.x : inp ? inp.mx : m.x;
    const y = hitting ? m.y : inp ? inp.my : m.y;
    // góc búa: giơ cao → nện xuống → nảy lại
    const u = m.t;
    const ang = hitting ? (u < 0.4 ? lerp(-0.9, 0.55, ease.inCubic(u / 0.4)) : lerp(0.55, -0.5, ease.outCubic((u - 0.4) / 0.6))) : -0.5;
    ctx.save();
    ctx.translate(x + 46, y + 6);
    ctx.rotate(ang);
    // cán
    roundRectPath(ctx, -8, -4, 16, 104, 8);
    ink(ctx, "#b98352", 3.4);
    // đầu búa
    roundRectPath(ctx, -62, -46, 124, 58, 16);
    ink(ctx, "#e8b06a", 4);
    roundRectPath(ctx, -62, -46, 26, 58, 12);
    ink(ctx, darken("#e8b06a", 0.18), 3);
    roundRectPath(ctx, 36, -46, 26, 58, 12);
    ink(ctx, darken("#e8b06a", 0.18), 3);
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    roundRectPath(ctx, -30, -38, 60, 10, 5);
    ctx.fill();
    ctx.restore();
  }

  /* ----------------------------- hỗ trợ kiểm thử --------------------------- */

  /** Danh sách hang đang có mục tiêu nên đập (dùng cho bot kiểm thử). */
  targets() {
    const out: number[] = [];
    this.holes.forEach((h, i) => {
      if (i === this.kingHole && this.t >= KING_AT && !this.kingDead && this.kingT > 0.12) out.push(i);
      else if (h.slime && h.slime.kind !== "red" && (h.slime.state === "up" || h.slime.state === "rise")) out.push(i);
    });
    return out;
  }
}

export const create: MiniFactory = (env) => new SlimeGame(env);
