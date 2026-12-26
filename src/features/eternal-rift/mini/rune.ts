/**
 * Giải Cổ Ngữ (Group C): xoay các phiến đá khắc rãnh để năng lượng chảy từ
 * nguồn sáng tới mọi ấn cổ.
 *
 * Bảng sinh từ một cây khung ngẫu nhiên mọc ra từ nguồn (Khó có thể hai nguồn,
 * tức một rừng hai cây), mọi nút lá là một ấn cổ. Hướng gốc của mọi phiến chính
 * là lời giải, rồi mới xáo góc xoay: bảng nào cũng giải được trong `par` lượt,
 * với par = số lượt ít nhất để đưa mọi phiến về lời giải gốc (có tính phiến đối
 * xứng và xoay hai chiều). Hiếm khi các phiến đang xáo tình cờ tạo lối tắt ngoài
 * cây, nên số lượt tối thiểu thật có thể còn nhỏ hơn par; giới hạn lượt = par + dư.
 *
 * Điểm (nhân hệ số độ khó): mỗi ấn thắp lần đầu 30, phản ứng dây chuyền 25 cho
 * mỗi ấn thêm trong cùng một lượt xoay, giải xong 300 + 35 mỗi lượt thừa + tối đa
 * 400 thưởng tốc độ (cạn dần tới mốc `fast` giây); mỗi gợi ý −80, nhưng gợi ý
 * không bao giờ ăn vào điểm của các ấn đã thắp.
 */

import { clamp, clamp01, ease, lerp, TAU } from "../core/math";
import type { Rng } from "../core/rng";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, darkPanel, drawHero, hash, hints, hudTop, K, keycap, label, MiniFx, paintMotes, paintRays, paintSky,
  paintVignette, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

/**
 * Thông số theo độ khó. `seals`: khoảng số ấn cổ mong muốn; `spare`: số lượt dư so
 * với par; `fast`: số giây mà sau đó thưởng tốc độ về 0; `two`: xác suất có hai nguồn.
 */
export const RUNE_TIERS = [
  { n: 4, spare: 10, locks: 0, seals: [3, 6], two: 0, mult: 1, fast: 70 },
  { n: 5, spare: 9, locks: 2, seals: [5, 8], two: 0, mult: 1.3, fast: 105 },
  { n: 6, spare: 8, locks: 4, seals: [7, 11], two: 0.6, mult: 1.55, fast: 150 },
];
export const RUNE_SCORE = { seal: 30, chain: 25, solve: 300, move: 35, time: 400, hint: -80 };
export const RUNE_TIME = 180;
export const RUNE_HINTS = 3;
const END_WIN = 2.1;
const END_LOSE = 1.5;
const BOARD = 432;
const BX = 434;
const BY = 166;
/** Vector của bốn cạnh: 0 Bắc, 1 Đông, 2 Nam, 3 Tây. */
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const ENERGY = "#8fe6ff";
const GOLD = "#ffe58a";

/** Xoay mặt nạ bốn cạnh sang phải `k` lần 90°. */
export const rotMask = (m: number, k: number) => {
  const q = ((k % 4) + 4) % 4;
  return ((m << q) | (m >> (4 - q))) & 15;
};
const bits = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
/** Chu kỳ đối xứng của phiến: chữ thập 1, thẳng 2, còn lại 4. */
export const tilePeriod = (base: number) => (base === 15 ? 1 : base === 5 || base === 10 ? 2 : 4);

export interface RuneTile {
  /** Mặt nạ rãnh ở hướng lời giải (bit 0..3 = Bắc, Đông, Nam, Tây). */
  base: number;
  /** Số lần đã xoay phải 90° so với lời giải (0..3). */
  rot: number;
  /** Khoá vàng: đã đúng hướng, không xoay được. */
  locked: boolean;
  /** Đã được gợi ý xoay đúng rồi khoá lại. */
  hinted: boolean;
  source: boolean;
  seal: boolean;
  /** Chỉ số ký tự rune của ấn. */
  glyph: number;
  powered: boolean;
  /** Số phiến tính từ nguồn theo dòng năng lượng hiện tại (−1 nếu không có điện). */
  depth: number;
  /** Cạnh mà năng lượng đi vào (−1 với nguồn hoặc phiến tối). */
  from: number;
  /** Ấn đã từng được thắp (để không cộng điểm hai lần). */
  everLit: boolean;
  /* diễn hoạt */
  ang: number;
  angFrom: number;
  angTo: number;
  spinT: number;
  glow: number;
  delay: number;
  bump: number;
  flash: number;
}

export type RuneEnd = "solved" | "moves" | "time";

/** Ký tự rune vẽ bằng nét: mỗi nét là dãy toạ độ trong ô −1..1. */
const GLYPHS: number[][][] = [
  [[0, -1, 0, 1], [0, -1, 0.7, -0.35], [0, -0.1, 0.7, 0.5]],
  [[-0.55, -1, -0.55, 1], [-0.55, -1, 0.6, -0.25, -0.55, 0.35]],
  [[-0.7, 1, 0, -1, 0.7, 1], [-0.36, 0.1, 0.36, 0.1]],
  [[0, -1, 0, 1], [-0.7, -0.3, 0, -1, 0.7, -0.3]],
  [[-0.7, -1, 0.7, 1], [0.7, -1, -0.7, 1]],
  [[0, -1, 0, 1], [-0.7, -0.55, 0.7, 0.55], [0.7, -0.55, -0.7, 0.55]],
  [[-0.6, -1, -0.6, 1], [0.6, -1, 0.6, 1], [-0.6, -0.4, 0.6, 0.4]],
  [[0, -1, 0.7, 0, 0, 1, -0.7, 0, 0, -1]],
  [[-0.7, -1, 0, 0, -0.7, 1], [0.05, -1, 0.75, 0, 0.05, 1]],
  [[0, 1, 0, -0.2], [-0.7, -1, 0, -0.2, 0.7, -1]],
  [[-0.6, 1, -0.6, -1, 0.6, -0.3, -0.6, 0.2, 0.6, 1]],
  [[0, -1, 0, 1], [-0.7, -0.5, 0, -1, 0.7, -0.5], [-0.7, 0.5, 0, 0, 0.7, 0.5]],
];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];

/** Mọc một rừng cây khung phủ kín lưới n×n từ các nguồn. Trả về mặt nạ cạnh của từng ô. */
function growForest(rng: Rng, n: number, two: boolean) {
  const total = n * n;
  const masks = new Array<number>(total).fill(0);
  const seen = new Array<boolean>(total).fill(false);
  const srcs = [rng.int(0, total - 1)];
  if (two) {
    const far: number[] = [];
    for (let i = 0; i < total; i++) {
      if (Math.abs(Math.floor(i / n) - Math.floor(srcs[0] / n)) + Math.abs((i % n) - (srcs[0] % n)) >= n - 1) far.push(i);
    }
    srcs.push(rng.pick(far));
  }
  const active: number[] = [];
  const free = (a: number) => {
    const out: number[] = [];
    for (let d = 0; d < 4; d++) {
      const r = Math.floor(a / n) + DR[d];
      const c = (a % n) + DC[d];
      if (r >= 0 && c >= 0 && r < n && c < n && !seen[r * n + c]) out.push(d);
    }
    return out;
  };
  const link = (a: number, d: number) => {
    const b = (Math.floor(a / n) + DR[d]) * n + (a % n) + DC[d];
    masks[a] |= 1 << d;
    masks[b] |= 1 << ((d + 2) & 3);
    seen[b] = true;
    active.push(b);
  };
  for (const s of srcs) {
    seen[s] = true;
    active.push(s);
  }
  // mỗi nguồn nối ngay một ô kề để không nguồn nào bị cô lập
  for (const s of srcs) {
    const opts = free(s);
    if (opts.length) link(s, rng.pick(opts));
  }
  // "growing tree": thường đi tiếp từ ô mới nhất (hành lang dài), thỉnh thoảng rẽ nhánh từ ô bất kỳ
  while (active.length) {
    const k = rng.chance(0.7) ? active.length - 1 : rng.int(0, active.length - 1);
    const opts = free(active[k]);
    if (!opts.length) {
      active.splice(k, 1);
      continue;
    }
    link(active[k], rng.pick(opts));
  }
  return { masks, srcs };
}

export class RuneGame implements MiniGame {
  done = false;
  readonly n: number;
  readonly tiles: RuneTile[] = [];
  readonly sealCount: number;
  /** Số lượt xoay tối thiểu của bảng lúc bắt đầu. */
  readonly par0: number;
  readonly moveLimit: number;
  moves = 0;
  movesLeft: number;
  hintsLeft = RUNE_HINTS;
  hintsUsed = 0;
  bestChain = 0;
  t = 0;
  reason: RuneEnd | null = null;
  hover = -1;
  /** Điểm của các ấn đã thắp (không bị gợi ý trừ). */
  sealPts = 0;
  /** Điểm thưởng: dây chuyền, giải xong, lượt thừa, tốc độ (gợi ý trừ vào đây). */
  bonus = 0;

  private readonly cfg: (typeof RUNE_TIERS)[number];
  private readonly ts: number;
  /** Độ sâu của từng phiến trong cây lời giải (để gợi ý ưu tiên phiến gần nguồn). */
  private readonly solDepth: number[];
  private fx = new MiniFx();
  private cast = new Swing(0.34);
  private later: { t: number; fn: () => void }[] = [];
  private endT = 0;
  private bannerT = 9;
  private bannerText = "";
  private bannerSub = "";
  private mx = STAGE_W / 2;
  private warned = false;
  private hintTile = -1;
  private hintT = 9;
  private clock = 0;

  constructor(private env: MiniEnv) {
    const tier = clamp(Math.round(env.tier), 0, 2);
    const cfg = RUNE_TIERS[tier];
    this.cfg = cfg;
    const n = cfg.n;
    this.n = n;
    this.ts = BOARD / n;
    const rng = env.rng;
    const total = n * n;
    const two = cfg.two > 0 && rng.chance(cfg.two);
    // cây khung: thử lại vài lần để số ấn cổ nằm trong khoảng đẹp của độ khó
    let forest = growForest(rng, n, two);
    for (let tries = 0; tries < 40; tries++) {
      const src = forest.srcs;
      const seals = forest.masks.filter((m, i) => bits(m) === 1 && !src.includes(i)).length;
      if (seals >= cfg.seals[0] && seals <= cfg.seals[1]) break;
      forest = growForest(rng, n, two);
    }
    let glyph = rng.int(0, GLYPHS.length - 1);
    for (let i = 0; i < total; i++) {
      const source = forest.srcs.includes(i);
      const seal = bits(forest.masks[i]) === 1 && !source;
      this.tiles.push({
        base: forest.masks[i], rot: 0, locked: false, hinted: false, source, seal, glyph: seal ? glyph++ % GLYPHS.length : 0,
        powered: false, depth: -1, from: -1, everLit: false, ang: 0, angFrom: 0, angTo: 0, spinT: 1, glow: 0, delay: 0, bump: 0, flash: 0,
      });
    }
    this.sealCount = this.tiles.filter((t) => t.seal).length;
    // độ sâu trong lời giải
    this.recompute();
    this.solDepth = this.tiles.map((t) => t.depth);
    // khoá vàng: vài phiến góc / chữ T đã nằm đúng hướng
    const lockable = rng.shuffle(this.tiles.map((t, i) => (!t.source && bits(t.base) >= 2 && bits(t.base) <= 3 ? i : -1)).filter((i) => i >= 0));
    for (let k = 0; k < cfg.locks && k < lockable.length; k++) this.tiles[lockable[k]].locked = true;
    // xáo góc xoay: đủ rối, và không ấn nào sáng sẵn
    for (let tries = 0; tries < 40; tries++) {
      for (const t of this.tiles) t.rot = t.locked || tilePeriod(t.base) === 1 ? 0 : rng.int(0, 3);
      this.recompute();
      const par = this.par;
      const lit = this.tiles.filter((t) => t.seal && t.powered).length;
      if (par >= Math.ceil(total * 0.6) && par <= Math.floor(total * 1.15) && lit === 0) break;
    }
    for (const t of this.tiles) {
      t.ang = t.angFrom = t.angTo = t.rot;
      t.glow = t.powered ? 1 : 0;
      if (t.seal && t.powered) t.everLit = true;
    }
    this.par0 = this.par;
    this.moveLimit = this.par0 + cfg.spare;
    this.movesLeft = this.moveLimit;
  }

  /* ------------------------------- hình học ------------------------------- */

  tileCenter(i: number) {
    return { x: BX + ((i % this.n) + 0.5) * this.ts, y: BY + (Math.floor(i / this.n) + 0.5) * this.ts };
  }

  tileAt(x: number, y: number) {
    const c = Math.floor((x - BX) / this.ts);
    const r = Math.floor((y - BY) / this.ts);
    return r >= 0 && c >= 0 && r < this.n && c < this.n ? r * this.n + c : -1;
  }

  /* -------------------------------- trạng thái ----------------------------- */

  get mult() {
    return this.cfg.mult;
  }

  get timeLeft() {
    return Math.max(0, RUNE_TIME - this.t);
  }

  /** Mặt nạ rãnh hiện tại của phiến `i`. */
  maskOf(i: number) {
    return rotMask(this.tiles[i].base, this.tiles[i].rot);
  }

  /** Số lượt xoay tối thiểu để phiến `i` về đúng hướng (có tính đối xứng và xoay hai chiều). */
  cost(i: number) {
    const t = this.tiles[i];
    const p = tilePeriod(t.base);
    const k = t.rot % p;
    return Math.min(k, p - k);
  }

  /** Số lượt xoay tối thiểu còn lại của cả bảng. */
  get par() {
    let s = 0;
    for (let i = 0; i < this.tiles.length; i++) s += this.cost(i);
    return s;
  }

  get litSeals() {
    let k = 0;
    for (const t of this.tiles) if (t.seal && t.powered) k++;
    return k;
  }

  /** Điểm thô chưa trừ gợi ý. */
  get raw() {
    return this.sealPts + this.bonus;
  }

  get score() {
    return Math.round(this.sealPts + Math.max(0, this.bonus + this.hintsUsed * RUNE_SCORE.hint * this.mult));
  }

  /** Thưởng tốc độ nếu giải xong ngay lúc này. */
  get speedBonus() {
    return Math.round(RUNE_SCORE.time * this.mult * clamp01(1 - this.t / this.cfg.fast));
  }

  /** Dòng năng lượng: BFS từ các nguồn qua những cạnh có rãnh khớp nhau ở cả hai phía. */
  private recompute() {
    const n = this.n;
    const q: number[] = [];
    this.tiles.forEach((t, i) => {
      t.powered = t.source;
      t.depth = t.source ? 0 : -1;
      t.from = -1;
      if (t.source) q.push(i);
    });
    for (let h = 0; h < q.length; h++) {
      const a = q[h];
      const m = this.maskOf(a);
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const r = Math.floor(a / n) + DR[d];
        const c = (a % n) + DC[d];
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const b = r * n + c;
        const back = (d + 2) & 3;
        if (this.tiles[b].powered || !(this.maskOf(b) & (1 << back))) continue;
        this.tiles[b].powered = true;
        this.tiles[b].depth = this.tiles[a].depth + 1;
        this.tiles[b].from = back;
        q.push(b);
      }
    }
  }

  /* -------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.cast.update(dt);
    this.clock += dt;
    this.stepAnim(dt);
    this.mx = inp.mx;
    this.hover = this.tileAt(inp.mx, inp.my);
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.done = true;
      return;
    }
    if (this.done) return;
    this.t += dt;
    if (inp.altP) this.hint();
    if (this.hover >= 0) {
      if (inp.downP) this.rotate(this.hover, 1);
      if (inp.rightP) this.rotate(this.hover, -1);
    }
    if (!this.reason && this.timeLeft <= 15 && !this.warned) {
      this.warned = true;
      this.env.sfx("telegraph", 0.5);
    }
    if (!this.reason && this.t >= RUNE_TIME) this.finish("time");
  }

  private stepAnim(dt: number) {
    this.bannerT += dt;
    this.hintT += dt;
    for (const t of this.tiles) {
      if (t.spinT < 1) {
        t.spinT = Math.min(1, t.spinT + dt / 0.2);
        t.ang = lerp(t.angFrom, t.angTo, ease.outBack(t.spinT));
      }
      t.bump = Math.max(0, t.bump - dt * 4);
      t.flash = Math.max(0, t.flash - dt * 2.2);
      if (t.powered && this.reason !== "moves" && this.reason !== "time") {
        if (t.delay > 0) t.delay -= dt;
        else t.glow = Math.min(1, t.glow + dt * 6);
      } else {
        t.delay = 0;
        t.glow = Math.max(0, t.glow - dt * (this.reason ? 1.6 : 8));
      }
    }
    for (let i = this.later.length - 1; i >= 0; i--) {
      this.later[i].t -= dt;
      if (this.later[i].t <= 0) {
        const fn = this.later[i].fn;
        this.later.splice(i, 1);
        fn();
      }
    }
  }

  /** Xoay phiến `i`: `dir` = 1 xoay phải 90°, −1 xoay trái. Trả true nếu phiến xoay được. */
  rotate(i: number, dir: 1 | -1) {
    if (this.reason || this.done || i < 0 || i >= this.tiles.length) return false;
    const t = this.tiles[i];
    const p = this.tileCenter(i);
    if (t.locked || t.hinted) {
      t.bump = 1;
      this.env.sfx("block", 0.6);
      this.fx.text(p.x, p.y - this.ts * 0.5, t.locked ? "Khoá vàng!" : "Đã khoá", K.goldLight, 20, 0.7);
      return false;
    }
    t.angFrom = t.ang;
    t.angTo += dir;
    t.spinT = 0;
    this.cast.start();
    t.rot = (t.rot + dir + 4) & 3;
    if (tilePeriod(t.base) === 1) {
      // chữ thập xoay kiểu gì cũng như nhau: cho quay chơi, không tính lượt
      this.env.sfx("tick", 0.5);
      return true;
    }
    this.moves += 1;
    this.movesLeft -= 1;
    this.env.sfx("clink", 0.7);
    this.fx.burst(p.x, p.y, { n: 4, kind: "chip", color: ["#d8d2e6", "#8a80a0"], speed: 130, gravity: 500, r: 3.4, life: 0.35 });
    this.applyFlow(true);
    if (!this.reason && this.movesLeft <= 0) this.finish("moves");
    else if (!this.reason && this.movesLeft === 3) this.fx.text(p.x, p.y - this.ts * 0.6, "Còn 3 lượt!", K.miss, 22, 1);
    return true;
  }

  /** Tính lại dòng năng lượng sau một thay đổi; cộng điểm cho ấn mới sáng và kiểm tra giải xong. */
  private applyFlow(byPlayer: boolean) {
    const was = this.tiles.map((t) => t.powered);
    this.recompute();
    let minD = 1e9;
    this.tiles.forEach((t, i) => {
      if (t.powered && !was[i]) minD = Math.min(minD, t.depth);
    });
    const fresh: number[] = [];
    let lit = 0;
    this.tiles.forEach((t, i) => {
      if (!t.powered || was[i]) return;
      t.delay = (t.depth - minD) * 0.06;
      if (t.seal) {
        lit++;
        if (!t.everLit) fresh.push(i);
        const p = this.tileCenter(i);
        this.later.push({
          t: t.delay + 0.08,
          fn: () => {
            t.flash = 1;
            this.fx.ring(p.x, p.y, ENERGY, 10, this.ts * 0.85, 0.45, 5);
            this.fx.burst(p.x, p.y, { n: 9, kind: "spark", color: [ENERGY, "#ffffff"], speed: 190, gravity: 60, r: 7, life: 0.7 });
          },
        });
      }
    });
    if (lit > 0) {
      const total = this.litSeals;
      this.later.push({ t: 0.1, fn: () => this.env.note(SCALE[Math.min(SCALE.length - 1, total)] - 5, 0.2, 0.12) });
      this.env.sfx("zap", 0.35);
    }
    for (const i of fresh) {
      const t = this.tiles[i];
      t.everLit = true;
      const p = this.tileCenter(i);
      const pts = Math.round(RUNE_SCORE.seal * this.mult);
      this.sealPts += pts;
      this.later.push({ t: t.delay + 0.1, fn: () => this.fx.text(p.x, p.y - this.ts * 0.42, `+${pts}`, K.goldLight, 24, 0.9) });
    }
    if (byPlayer && fresh.length >= 2) {
      // một lượt xoay thắp nhiều ấn cùng lúc
      const bonus = Math.round(RUNE_SCORE.chain * (fresh.length - 1) * this.mult);
      this.bonus += bonus;
      this.bestChain = Math.max(this.bestChain, fresh.length);
      this.later.push({
        t: 0.25,
        fn: () => {
          this.env.sfx("upgrade", 0.6);
          this.fx.text(STAGE_W / 2 + 10, BY - 10, `PHẢN ỨNG DÂY CHUYỀN x${fresh.length}!  +${bonus}`, GOLD, 30, 1.5);
          this.fx.flash(ENERGY, 0.2);
          this.fx.shake(5, 0.2);
        },
      });
    }
    if (this.litSeals === this.sealCount) this.finish("solved");
  }

  /** E: xoay một phiến đang sai về đúng hướng rồi khoá lại. Không tốn lượt, nhưng trừ điểm. */
  hint() {
    if (this.reason || this.done) return false;
    if (this.hintsLeft <= 0) {
      this.env.sfx("block", 0.6);
      this.fx.text(STAGE_W / 2, BY - 10, "Đã hết gợi ý", K.miss, 22, 0.9);
      return false;
    }
    let pick = -1;
    this.tiles.forEach((t, i) => {
      if (this.cost(i) > 0 && !t.locked && (pick < 0 || this.solDepth[i] < this.solDepth[pick])) pick = i;
    });
    if (pick < 0) return false;
    const t = this.tiles[pick];
    // quay theo chiều ngắn nhất về hướng lời giải
    const back = t.rot <= 2 ? -t.rot : 1;
    t.angFrom = t.ang;
    t.angTo += back;
    t.spinT = 0;
    t.rot = 0;
    t.hinted = true;
    this.hintsLeft -= 1;
    this.hintsUsed += 1;
    this.hintTile = pick;
    this.hintT = 0;
    const p = this.tileCenter(pick);
    this.env.sfx("heal", 0.6);
    this.fx.ring(p.x, p.y, "#b8c8ff", 12, this.ts, 0.5, 6);
    this.fx.text(p.x, p.y - this.ts * 0.55, `Gợi ý  ${Math.round(RUNE_SCORE.hint * this.mult)}`, "#c8d4ff", 22, 1.1);
    this.applyFlow(false);
    return true;
  }

  private finish(reason: RuneEnd) {
    if (this.reason) return;
    this.reason = reason;
    if (reason === "solved") {
      const m = this.mult;
      const moveBonus = Math.round(this.movesLeft * RUNE_SCORE.move * m);
      const timeBonus = this.speedBonus;
      this.bonus += Math.round(RUNE_SCORE.solve * m) + moveBonus + timeBonus;
      this.endT = END_WIN;
      this.bannerT = -0.45;
      this.bannerText = "GIẢI XONG CỔ NGỮ!";
      this.bannerSub = `Lượt thừa +${moveBonus}  ·  Tốc độ +${timeBonus}`;
      this.later.push({
        t: 0.45,
        fn: () => {
          this.env.sfx("fanfare", 0.8);
          this.fx.flash("#fff3b0", 0.4);
          this.fx.shake(7, 0.35);
          this.fx.burst(STAGE_W / 2 + 10, BY + BOARD / 2, { n: 34, kind: "star", color: [GOLD, "#ffffff", ENERGY], speed: 520, gravity: 320, r: 10, life: 1.3 });
        },
      });
      // các ấn lần lượt bừng sáng
      let k = 0;
      this.tiles.forEach((t, i) => {
        if (!t.seal) return;
        const p = this.tileCenter(i);
        const order = k++;
        this.later.push({
          t: 0.5 + order * 0.09,
          fn: () => {
            t.flash = 1;
            this.env.note(SCALE[Math.min(SCALE.length - 1, order)] - 5, 0.16, 0.09);
            this.fx.ring(p.x, p.y, GOLD, 12, this.ts, 0.5, 5);
            this.fx.burst(p.x, p.y, { n: 8, kind: "spark", color: [GOLD, "#ffffff"], speed: 220, gravity: 60, r: 8, life: 0.8 });
          },
        });
      });
    } else {
      this.endT = END_LOSE;
      this.bannerT = -0.2;
      this.bannerText = reason === "moves" ? "HẾT LƯỢT XOAY!" : "HẾT GIỜ!";
      this.bannerSub = `Đã thắp ${this.litSeals}/${this.sealCount} ấn cổ`;
      this.later.push({ t: 0.2, fn: () => this.env.sfx("fail", 0.7) });
      this.fx.shake(6, 0.3);
    }
  }

  outcome(): MiniOutcome {
    const s = Math.floor(this.t);
    return {
      score: this.score,
      success: this.reason === "solved",
      stats: [
        { label: "Ấn cổ thắp sáng", value: `${this.litSeals}/${this.sealCount}` },
        { label: "Lượt xoay", value: `${this.moves} (tối thiểu ${this.par0})` },
        { label: "Thời gian", value: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` },
        { label: "Dây chuyền lớn nhất", value: this.bestChain >= 2 ? `x${this.bestChain}` : "—" },
        { label: "Gợi ý đã dùng", value: `${this.hintsUsed}/${RUNE_HINTS}` },
      ],
      events: this.reason === "solved" ? [{ type: "rune_solve", n: 1 }] : [],
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);
    this.drawTable(ctx, time);
    for (let i = 0; i < this.tiles.length; i++) if (i !== this.hover) this.drawTile(ctx, i, time);
    if (this.hover >= 0) this.drawTile(ctx, this.hover, time);
    this.drawHeroNow(ctx, time);
    paintMotes(ctx, view, time, 22, "#bfe8ff", 3);
    fx.draw(ctx);
    ctx.restore();
    this.drawHud(ctx, view, time);
    paintVignette(ctx, view, 0.5);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    const par = (this.mx - STAGE_W / 2) * 0.01;
    const FLOOR = 196;
    // tường đá
    paintSky(ctx, view, [[0, "#241c3a"], [0.6, "#352a50"], [1, "#43345c"]], view.top, FLOOR);
    ctx.strokeStyle = "rgba(255,255,255,0.045)";
    ctx.lineWidth = 2;
    for (let row = 0; row * 34 + Math.min(view.top, 0) < FLOOR; row++) {
      const y = Math.min(view.top, 0) + row * 34;
      ctx.beginPath();
      ctx.moveTo(view.left, y);
      ctx.lineTo(view.right, y);
      ctx.stroke();
      for (let x = view.left - ((row % 2) * 46 + 20); x < view.right; x += 92) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 34);
        ctx.stroke();
      }
    }
    // hai ô cửa vòm nhìn ra trời đêm
    for (const [wx, moon] of [[352, false], [948, true]] as const) {
      const x = wx - par;
      const arch = (grow: number) => {
        ctx.beginPath();
        ctx.moveTo(x - 56 - grow, 176 + grow);
        ctx.lineTo(x - 56 - grow, 86);
        ctx.quadraticCurveTo(x - 56 - grow, 22 - grow, x, 22 - grow);
        ctx.quadraticCurveTo(x + 56 + grow, 22 - grow, x + 56 + grow, 86);
        ctx.lineTo(x + 56 + grow, 176 + grow);
        ctx.closePath();
      };
      arch(11);
      ink(ctx, "#5d4f78", 3.4);
      arch(0);
      ctx.save();
      ctx.clip();
      const g = ctx.createLinearGradient(0, 20, 0, 180);
      g.addColorStop(0, "#1b2452");
      g.addColorStop(1, "#4a4a90");
      ctx.fillStyle = g;
      ctx.fillRect(x - 60, 16, 120, 164);
      for (let i = 0; i < 9; i++) {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * (0.7 + hash(i + wx) * 1.4) + i));
        ctx.globalAlpha = tw;
        sparkle(ctx, x - 48 + hash(i * 3.1 + wx) * 96, 34 + hash(i * 7.7 + wx) * 110, 2 + hash(i + 5) * 3, "#ffffff", 0);
      }
      ctx.globalAlpha = 1;
      if (moon) {
        ctx.beginPath();
        ctx.arc(x + 14, 74, 20, 0, TAU);
        ctx.fillStyle = "#f6f1ff";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + 23, 68, 17, 0, TAU);
        ctx.fillStyle = "#28306a";
        ctx.fill();
      }
      ctx.restore();
      arch(0);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x, 176);
      ctx.moveTo(x - 56, 104);
      ctx.lineTo(x + 56, 104);
      ctx.strokeStyle = "#5d4f78";
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    // sàn đá lát ô, kéo xuống hết view
    const bottom = Math.max(view.bottom, STAGE_H);
    const g = ctx.createLinearGradient(0, FLOOR, 0, bottom);
    g.addColorStop(0, "#5b4a6c");
    g.addColorStop(1, "#33273f");
    ctx.fillStyle = g;
    ctx.fillRect(view.left, FLOOR, view.right - view.left, bottom - FLOOR + 2);
    ctx.fillStyle = "#2a2036";
    ctx.fillRect(view.left, FLOOR - 4, view.right - view.left, 8);
    ctx.strokeStyle = "rgba(20,12,30,0.32)";
    ctx.lineWidth = 2.4;
    for (let k = 0; k < 9; k++) {
      const y = FLOOR + 14 + k * k * 8.4 + k * 22;
      if (y > bottom) break;
      ctx.beginPath();
      ctx.moveTo(view.left, y);
      ctx.lineTo(view.right, y);
      ctx.stroke();
    }
    for (let k = -12; k <= 12; k++) {
      ctx.beginPath();
      ctx.moveTo(STAGE_W / 2 + k * 70, FLOOR);
      ctx.lineTo(STAGE_W / 2 + k * 190, bottom);
      ctx.stroke();
    }
    paintRays(ctx, view, time, "rgba(170,190,255,0.045)", 3);
    // kệ sách đặt tránh các bảng HUD để chữ không bị nền rối làm khó đọc
    this.drawShelf(ctx, 100 - par * 1.6, 338, 1);
    this.drawCandle(ctx, 344, 354, time, 1);
    this.drawBooks(ctx, 112, 520);
    this.drawShelf(ctx, 1194 - par * 2.2, 642, 1.12);
    this.drawCandle(ctx, 964, 584, time + 2.3, 1.15);
    this.drawBooks(ctx, 1066, 652);
  }

  /** Kệ sách cao dựa tường. (x, y) là giữa chân kệ. */
  private drawShelf(ctx: Ctx, px: number, py: number, s: number) {
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(s, s);
    const x = 0;
    const y = 0;
    const seed = px > STAGE_W / 2 ? 41 : 7;
    ctx.fillStyle = "rgba(10,6,20,0.3)";
    ellipsePath(ctx, x, y + 4, 86, 12);
    ctx.fill();
    roundRectPath(ctx, x - 74, y - 236, 148, 236, 8);
    ink(ctx, "#7a5236", 3.4);
    const cols = ["#c8545a", "#4f8ac8", "#d9a441", "#6fae6a", "#9a6ad0", "#d07a4a", "#5fb0b0"];
    for (let row = 0; row < 4; row++) {
      const sy = y - 226 + row * 56;
      roundRectPath(ctx, x - 64, sy, 128, 46, 4);
      ink(ctx, "#3a2636", 2.4);
      let bx = x - 61;
      for (let k = 0; bx < x + 52; k++) {
        const w = 9 + hash(row * 9.1 + k * 3.3 + seed) * 8;
        const h = 30 + hash(row * 5.7 + k * 1.9 + seed) * 12;
        const lean = hash(row * 2.3 + k * 7.1 + seed) > 0.86;
        ctx.save();
        ctx.translate(bx + w / 2, sy + 46);
        if (lean) ctx.rotate(0.22);
        roundRectPath(ctx, -w / 2, -h, w, h, 2);
        ink(ctx, cols[(row * 3 + k) % cols.length], 1.8);
        ctx.fillStyle = "rgba(255,240,200,0.6)";
        ctx.fillRect(-w / 2 + 2, -h + 6, w - 4, 2.4);
        ctx.restore();
        bx += w + (lean ? 5 : 1);
      }
    }
    ctx.restore();
  }

  /** Chân nến ba ngọn. */
  private drawCandle(ctx: Ctx, x: number, y: number, time: number, s: number) {
    ctx.fillStyle = "rgba(10,6,20,0.3)";
    ellipsePath(ctx, x, y + 3, 30 * s, 8 * s);
    ctx.fill();
    roundRectPath(ctx, x - 4 * s, y - 92 * s, 8 * s, 92 * s, 3 * s);
    ink(ctx, "#b98a3e", 2.6);
    ellipsePath(ctx, x, y, 22 * s, 7 * s);
    ink(ctx, "#b98a3e", 2.6);
    roundRectPath(ctx, x - 34 * s, y - 96 * s, 68 * s, 8 * s, 4 * s);
    ink(ctx, "#d9a441", 2.6);
    for (const dx of [-27, 0, 27]) {
      const cx = x + dx * s;
      const top = y - (dx === 0 ? 132 : 122) * s;
      roundRectPath(ctx, cx - 6 * s, top, 12 * s, y - 96 * s - top, 3 * s);
      ink(ctx, "#fff0d2", 2.2);
      const f = Math.sin(time * 9 + dx) * 2 * s;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, cx, top - 12 * s, (46 + Math.sin(time * 7 + dx) * 4) * s, "#ffb860", 0.55);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(cx - 5 * s, top - 2 * s);
      ctx.quadraticCurveTo(cx - 6 * s + f, top - 12 * s, cx + f * 0.7, top - 22 * s);
      ctx.quadraticCurveTo(cx + 6 * s + f, top - 12 * s, cx + 5 * s, top - 2 * s);
      ctx.closePath();
      ink(ctx, "#ffb347", 1.8);
      ellipsePath(ctx, cx, top - 7 * s, 2.4 * s, 4.4 * s);
      ctx.fillStyle = "#fff6c8";
      ctx.fill();
    }
  }

  /** Chồng sách cũ và cuộn giấy trên sàn. */
  private drawBooks(ctx: Ctx, x: number, y: number) {
    ctx.fillStyle = "rgba(10,6,20,0.3)";
    ellipsePath(ctx, x, y + 3, 62, 10);
    ctx.fill();
    const rows: [number, number, string][] = [[-52, 104, "#4f8ac8"], [-44, 92, "#c8545a"], [-50, 96, "#6fae6a"], [-36, 78, "#d9a441"]];
    rows.forEach(([dx, w, col], k) => {
      roundRectPath(ctx, x + dx, y - 18 - k * 18, w, 18, 4);
      ink(ctx, col, 2.6);
      ctx.fillStyle = "#fff0d2";
      ctx.fillRect(x + dx + w - 9, y - 15 - k * 18, 6, 12);
    });
    ctx.save();
    ctx.translate(x + 66, y - 8);
    ctx.rotate(-0.3);
    roundRectPath(ctx, -8, -30, 16, 60, 8);
    ink(ctx, "#fff0d2", 2.4);
    ctx.fillStyle = "#c8545a";
    ctx.fillRect(-8, -4, 16, 6);
    ctx.restore();
  }

  /** Bàn đá cổ: mặt bàn bo tròn có viền khắc, bề dày lộ ở mép dưới. */
  private drawTable(ctx: Ctx, time: number) {
    const m = 28;
    const x = BX - m;
    const y = BY - m;
    const w = BOARD + m * 2;
    ctx.fillStyle = "rgba(10,6,20,0.4)";
    ellipsePath(ctx, x + w / 2, y + w + 34, w * 0.56, 26);
    ctx.fill();
    roundRectPath(ctx, x, y + 24, w, w, 26);
    ink(ctx, "#4d4364", 4);
    roundRectPath(ctx, x, y, w, w, 26);
    ink(ctx, "#857a9c", 4);
    // viền khắc và hoa văn bốn góc
    roundRectPath(ctx, x + 9, y + 9, w - 18, w - 18, 19);
    ctx.strokeStyle = alpha("#3a3052", 0.7);
    ctx.lineWidth = 3;
    ctx.stroke();
    roundRectPath(ctx, x + 12, y + 12, w - 24, w - 24, 17);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    ctx.stroke();
    const won = this.reason === "solved";
    for (const [cx, cy] of [[x + 15, y + 15], [x + w - 15, y + 15], [x + 15, y + w - 15], [x + w - 15, y + w - 15]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, TAU);
      ink(ctx, won ? GOLD : "#6a5f84", 2);
    }
    // lòng bàn tối, nơi đặt các phiến đá
    roundRectPath(ctx, BX - 6, BY - 6, BOARD + 12, BOARD + 12, 14);
    ink(ctx, "#2b2340", 3);
    if (won) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, BX + BOARD / 2, BY + BOARD / 2, BOARD * 0.8, GOLD, 0.22 + 0.08 * Math.sin(time * 5));
      ctx.restore();
    }
  }

  private drawTile(ctx: Ctx, i: number, time: number) {
    const t = this.tiles[i];
    const { x, y } = this.tileCenter(i);
    const ts = this.ts;
    const half = ts / 2 - 3;
    const hov = i === this.hover && !this.reason;
    const canTurn = !t.locked && !t.hinted;
    const won = this.reason === "solved";
    const energy = won ? GOLD : ENERGY;
    const stone = (Math.floor(i / this.n) + (i % this.n)) % 2 ? "#bdb5cf" : "#b0a8c4";
    const lift = hov && canTurn ? 3 : 0;
    const shake = t.bump > 0 ? Math.sin(t.bump * 26) * 4 * t.bump : 0;
    const spin = t.spinT < 1 ? 1 + 0.07 * Math.sin(t.spinT * Math.PI) : 1;

    roundRectPath(ctx, x - half, y - half + 4, half * 2, half * 2, ts * 0.17);
    ctx.fillStyle = "rgba(10,6,20,0.45)";
    ctx.fill();

    ctx.save();
    ctx.translate(x + shake, y - lift);
    ctx.rotate((t.ang * Math.PI) / 2);
    ctx.scale(spin, spin);
    roundRectPath(ctx, -half, -half, half * 2, half * 2, ts * 0.17);
    ink(ctx, t.glow > 0 ? lighten(stone, 0.22 * t.glow) : stone, 2.6);
    roundRectPath(ctx, -half + 4, -half + 4, half * 2 - 8, half * 2 - 8, ts * 0.13);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.stroke();
    // rãnh khắc
    const arms: number[] = [];
    for (let d = 0; d < 4; d++) if (t.base & (1 << d)) arms.push(d);
    const path = () => {
      ctx.beginPath();
      for (const d of arms) {
        ctx.moveTo(0, 0);
        ctx.lineTo(DC[d] * half, DR[d] * half);
      }
    };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    path();
    ctx.strokeStyle = "#3d3358";
    ctx.lineWidth = ts * 0.24;
    ctx.stroke();
    path();
    ctx.strokeStyle = "#6c6288";
    ctx.lineWidth = ts * 0.11;
    ctx.stroke();
    if (t.glow > 0.01) {
      ctx.save();
      ctx.globalAlpha = t.glow;
      path();
      ctx.strokeStyle = energy;
      ctx.lineWidth = ts * 0.13;
      ctx.stroke();
      path();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = ts * 0.045;
      ctx.stroke();
      // xung ánh sáng chạy từ nguồn ra theo độ sâu của phiến
      if (t.depth >= 0) {
        const s = ((((time * 1.7 - t.depth) % 3) + 3) % 3);
        const inArm = t.from >= 0 ? (t.from - t.rot + 4) & 3 : -1;
        ctx.fillStyle = "#ffffff";
        if (s < 0.5 && inArm >= 0) {
          const q = 1 - s / 0.5;
          ctx.beginPath();
          ctx.arc(DC[inArm] * half * q, DR[inArm] * half * q, ts * 0.075, 0, TAU);
          ctx.fill();
        } else if (s >= 0.5 && s < 1) {
          const q = (s - 0.5) / 0.5;
          for (const d of arms) {
            if (d === inArm) continue;
            ctx.beginPath();
            ctx.arc(DC[d] * half * q, DR[d] * half * q, ts * 0.075, 0, TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
    ctx.restore();

    // phần không xoay theo phiến: quầng sáng, ấn cổ, nguồn, ổ khoá
    const cy = y - lift;
    if (t.glow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, cy, ts * 0.62, energy, 0.3 * t.glow);
      ctx.restore();
    }
    if (t.source) this.drawSource(ctx, x, cy, ts, time);
    else if (t.seal) this.drawSeal(ctx, x, cy, ts, t, time, energy);
    if (t.locked || t.hinted) {
      const col = t.locked ? "#f2c14e" : "#b8c8ff";
      const c = half - 2;
      ctx.strokeStyle = OUTLINE;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const pass of [0, 1]) {
        ctx.lineWidth = pass ? 3 : 6.5;
        ctx.strokeStyle = pass ? col : OUTLINE;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(x + shake + sx * c, cy + sy * (c - ts * 0.2));
          ctx.lineTo(x + shake + sx * c, cy + sy * c);
          ctx.lineTo(x + shake + sx * (c - ts * 0.2), cy + sy * c);
          ctx.stroke();
        }
      }
      // ổ khoá nhỏ ở góc
      const lx = x + shake + half - ts * 0.2;
      const ly = cy - half + ts * 0.2;
      const u = ts * 0.085;
      ctx.beginPath();
      ctx.arc(lx, ly - u * 0.5, u * 0.8, Math.PI, 0);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = u * 0.9;
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = u * 0.4;
      ctx.stroke();
      roundRectPath(ctx, lx - u * 1.2, ly - u * 0.5, u * 2.4, u * 1.9, u * 0.4);
      ink(ctx, col, 1.8);
    }
    if (hov) {
      roundRectPath(ctx, x - half - 1, cy - half - 1, half * 2 + 2, half * 2 + 2, ts * 0.18);
      ctx.strokeStyle = canTurn ? alpha("#ffffff", 0.7 + 0.3 * Math.sin(time * 7)) : alpha("#f2c14e", 0.8);
      ctx.lineWidth = 3.4;
      ctx.stroke();
    }
    if (i === this.hintTile && this.hintT < 1.4) {
      const u = this.hintT / 1.4;
      roundRectPath(ctx, x - half - 4 - u * 8, cy - half - 4 - u * 8, half * 2 + 8 + u * 16, half * 2 + 8 + u * 16, ts * 0.2);
      ctx.strokeStyle = alpha("#b8c8ff", 1 - u);
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }

  /** Nguồn sáng: viên tinh thể vàng có tia xoay. */
  private drawSource(ctx: Ctx, x: number, y: number, ts: number, time: number) {
    const r = ts * 0.25;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y, r * 3.2 + Math.sin(time * 4) * r * 0.25, "#ffe58a", 0.75);
    ctx.fillStyle = "rgba(255,243,176,0.2)";
    for (let k = 0; k < 6; k++) {
      const a = time * 0.7 + (k * TAU) / 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - 0.14) * r * 2.3, y + Math.sin(a - 0.14) * r * 2.3);
      ctx.lineTo(x + Math.cos(a + 0.14) * r * 2.3, y + Math.sin(a + 0.14) * r * 2.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.25);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r * 1.25);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ink(ctx, "#ffd34d", 2.6);
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.25);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = "#fff6c8";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x, y + r * 1.25);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = darken("#ffd34d", 0.18);
    ctx.fill();
    sparkle(ctx, x - r * 0.3, y - r * 0.5, r * 0.4 * (0.6 + 0.4 * Math.sin(time * 5)), "#ffffff", time);
  }

  /** Ấn cổ: huy hiệu tròn khắc một ký tự rune, bừng sáng khi có năng lượng. */
  private drawSeal(ctx: Ctx, x: number, y: number, ts: number, t: RuneTile, time: number, energy: string) {
    const r = ts * 0.29 * (1 + t.flash * 0.25);
    const on = t.glow;
    if (on > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, y, r * (2.7 + 0.25 * Math.sin(time * 4 + t.glyph)), energy, 0.6 * on);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ink(ctx, on > 0.5 ? "#f4fbff" : "#4a4064", 2.6);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.8, 0, TAU);
    ctx.strokeStyle = on > 0.5 ? alpha(darken(energy, 0.25), 0.9) : "#6a5f88";
    ctx.lineWidth = 2;
    ctx.stroke();
    const g = GLYPHS[t.glyph % GLYPHS.length];
    const u = r * 0.52;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = on > 0.5 ? darken(energy, 0.45) : "#8a80a8";
    ctx.lineWidth = Math.max(2, r * 0.17);
    for (const stroke of g) {
      ctx.beginPath();
      ctx.moveTo(x + stroke[0] * u * 0.8, y + stroke[1] * u);
      for (let k = 2; k < stroke.length; k += 2) ctx.lineTo(x + stroke[k] * u * 0.8, y + stroke[k + 1] * u);
      ctx.stroke();
    }
    if (on > 0.5) {
      const tw = Math.sin(time * 3.2 + t.glyph * 1.7);
      if (tw > 0.2) sparkle(ctx, x + r * 0.75, y - r * 0.75, r * 0.4 * tw, "#ffffff", time);
    }
  }

  private drawHeroNow(ctx: Ctx, time: number) {
    const won = this.reason === "solved";
    const lost = !!this.reason && !won;
    drawHero(ctx, this.env, 228, 632, {
      scale: 2.3, angle: 0.4, time,
      anim: won ? "victory" : lost ? "hit" : this.cast.active ? "cast" : "idle",
      u: lost ? clamp01(1 - this.endT / END_LOSE) * 0.5 : this.cast.u,
      face: won ? "happy" : lost ? "hurt" : this.litSeals > 0 && this.litSeals >= this.sealCount - 1 ? "happy" : undefined,
    });
  }

  private drawHud(ctx: Ctx, view: MiniView, time: number) {
    const R = Math.min(view.right, STAGE_W) - 18;
    const Bm = Math.min(view.bottom, STAGE_H);
    hudTop(ctx, view, time, {
      score: this.score, timeLeft: this.timeLeft, timeTotal: RUNE_TIME,
      right: `Lượt xoay: ${this.movesLeft}`, rightSub: `Ấn cổ ${this.litSeals}/${this.sealCount}`,
    });
    // bảng bên phải: ấn cổ, lượt, gợi ý
    const px = R - 318;
    const py = 150;
    darkPanel(ctx, px, py, 318, 236, 18);
    label(ctx, "ẤN CỔ", px + 18, py + 22, { size: 14, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    let k = 0;
    for (const t of this.tiles) {
      if (!t.seal) continue;
      const sx = px + 30 + (k % 8) * 37;
      const sy = py + 52 + Math.floor(k / 8) * 38;
      this.drawSeal(ctx, sx, sy, 50, t, time, this.reason === "solved" ? GOLD : ENERGY);
      k++;
    }
    const low = this.movesLeft <= 3;
    label(ctx, "LƯỢT XOAY CÒN LẠI", px + 18, py + 126, { size: 14, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    label(ctx, String(this.movesLeft), px + 300, py + 124, { size: 30 * (low ? 1 + 0.08 * Math.abs(Math.sin(time * 6)) : 1), align: "right", color: low ? K.red : K.goldLight });
    roundRectPath(ctx, px + 18, py + 144, 282, 10, 5);
    ctx.fillStyle = "#3a2a3e";
    ctx.fill();
    roundRectPath(ctx, px + 18, py + 144, Math.max(10, 282 * clamp01(this.movesLeft / this.moveLimit)), 10, 5);
    ctx.fillStyle = low ? K.red : K.gold;
    ctx.fill();
    const kw = keycap(ctx, px + 18, py + 186, "E", 26);
    label(ctx, `Gợi ý (${Math.round(RUNE_SCORE.hint * this.mult)} điểm)`, px + 28 + kw, py + 187, { size: 15, align: "left", weight: 700, lw: 3.2 });
    for (let h = 0; h < RUNE_HINTS; h++) {
      ctx.beginPath();
      ctx.arc(px + 246 + h * 24, py + 186, 8, 0, TAU);
      ink(ctx, h < this.hintsLeft ? "#b8c8ff" : "#4a3a50", 2.2);
    }
    const sp = this.reason ? 0 : this.speedBonus;
    label(ctx, sp > 0 ? `Thưởng tốc độ nếu xong ngay: +${sp}` : "Chữ thập xoay không tốn lượt", px + 18, py + 218, {
      size: 12, align: "left", color: sp > 0 ? "#bfe8ff" : "#cfc4dc", lw: 0, weight: 700,
    });

    if (this.t < 9 && !this.reason) {
      ctx.globalAlpha = clamp01((9 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2 + 10, Bm - 26, [["Chuột trái", "Xoay phải"], ["Chuột phải", "Xoay trái"], ["E", "Gợi ý"]], 22);
      ctx.globalAlpha = 1;
    }
    banner(ctx, this.bannerText, this.bannerT / (this.reason === "solved" ? END_WIN + 0.3 : END_LOSE + 0.2), {
      color: this.reason === "solved" ? K.goldLight : K.cream, size: 62, sub: this.bannerSub || undefined, y: STAGE_H * 0.4,
    });
  }
}

export const create: MiniFactory = (env) => new RuneGame(env);
