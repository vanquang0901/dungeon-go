import { beforeAll, describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { MAT_IDS } from "../meta/materials";
import type { Ctx } from "../render/draw";
import { DIG_CAP, DIG_IDLE, DIG_SCORE, DIG_TIERS, type DigCell, DigGame, type DigKind } from "./dig";
import { clearEdges, runMini, testEnv } from "./testkit";
import { emptyMiniInput, type MiniInput, type MiniView } from "./types";

/* ------------------------------ đồ nghề kiểm thử ----------------------------- */

/** ctx giả: mọi hàm vẽ là hàm rỗng, thuộc tính gán gì giữ nấy. */
function stubCtx(): Ctx {
  const grad = { addColorStop() {} };
  const store: Record<string | symbol, unknown> = { globalAlpha: 1, lineWidth: 1 };
  return new Proxy(store, {
    get(t, p) {
      if (p === "createLinearGradient" || p === "createRadialGradient") return () => grad;
      if (p === "measureText") return () => ({ width: 10 });
      if (p in t) return t[p];
      return () => {};
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
  }) as unknown as Ctx;
}

const VIEW: MiniView = { left: 0, top: 0, right: 1280, bottom: 720, scale: 1 };
const TALL: MiniView = { left: 0, top: -180, right: 1280, bottom: 900, scale: 0.7 };
const WIDE: MiniView = { left: -260, top: 0, right: 1540, bottom: 720, scale: 1 };

const TREASURES: DigKind[] = ["chest", "coins", "herbs", "tablet", "relic"];
const isTreasure = (c: DigCell) => TREASURES.includes(c.kind);
const cheb = (r1: number, c1: number, r2: number, c2: number) => Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));

/** Tính lại con số và số bẫy từ dữ liệu ô, độc lập với code của trò chơi. */
function truth(g: DigGame, r: number, c: number) {
  let num = 0;
  let traps = 0;
  g.cells.forEach((cell, i) => {
    const rr = Math.floor(i / g.n);
    const cc = i % g.n;
    if (isTreasure(cell) && !cell.dug) {
      const d = cheb(r, c, rr, cc);
      if (num === 0 || d < num) num = d;
    }
    if (cell.kind === "trap" && !cell.dug && cheb(r, c, rr, cc) === 1) traps++;
  });
  return { num, traps };
}

function checkShown(g: DigGame) {
  for (let r = 0; r < g.n; r++) {
    for (let c = 0; c < g.n; c++) {
      const cell = g.cells[r * g.n + c];
      const sh = g.shown(r, c);
      if (!cell.dug) expect(sh).toBeNull();
      else expect(sh).toEqual(truth(g, r, c));
    }
  }
}

/** Một bước mô phỏng với input cho trước. */
function step(g: DigGame, set: (inp: MiniInput) => void = () => {}, n = 1) {
  const inp = emptyMiniInput();
  for (let i = 0; i < n; i++) {
    clearEdges(inp);
    if (i === 0) set(inp);
    g.update(1 / 60, inp);
  }
}

const clickCell = (g: DigGame, r: number, c: number, right = false) =>
  step(g, (inp) => {
    const p = g.center(r, c);
    inp.mx = p.x;
    inp.my = p.y;
    if (right) inp.rightP = true;
    else inp.downP = true;
  });

/* ----------------------------------- bot ----------------------------------- */

interface Profile {
  name: string;
  /** Xác suất mỗi nhát đào dùng suy luận đầy đủ (giao mọi vòng số, loại trừ vùng đã biết). */
  full: number;
  /** Xác suất chỉ nhìn một con số gần nhất rồi đào đại một ô trên vòng của nó. Phần còn lại: đào bừa. */
  ring: number;
  /** Xác suất để ý dấu đầu lâu khi chọn ô. */
  trapSense: number;
  /** Dùng máy dò khi các vòng số còn mơ hồ. */
  scanner: boolean;
  /** Đã có rương chính và còn ≤ ngần này lượt thì dừng lấy điểm lượt thừa; −1 = không bao giờ tự dừng. */
  stopLeft: number;
}

const PROFILES: Profile[] = [
  { name: "mới chơi", full: 0, ring: 0.3, trapSense: 0.1, scanner: false, stopLeft: -1 },
  { name: "bình thường", full: 0.2, ring: 0.5, trapSense: 0.4, scanner: false, stopLeft: -1 },
  { name: "khá", full: 0.6, ring: 0.3, trapSense: 0.75, scanner: false, stopLeft: 1 },
  { name: "giỏi", full: 0.9, ring: 0.08, trapSense: 0.95, scanner: true, stopLeft: 2 },
  { name: "hoàn hảo", full: 1, ring: 0, trapSense: 1, scanner: true, stopLeft: 2 },
];
const RANDOM: Profile = { name: "đào bừa", full: 0, ring: 0, trapSense: 0, scanner: false, stopLeft: -1 };

/** Những gì người chơi nhìn thấy trên màn hình, quy về ràng buộc cho từng ô chưa đào. */
function analyse(g: DigGame) {
  const n = g.n;
  const N = n * n;
  const dug: { r: number; c: number; num: number; traps: number }[] = [];
  for (let i = 0; i < N; i++) {
    if (!g.cells[i].dug) continue;
    const sh = g.shown(Math.floor(i / n), i % n);
    if (sh) dug.push({ r: Math.floor(i / n), c: i % n, ...sh });
  }
  const possible: boolean[] = [];
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / n);
    const c = i % n;
    possible.push(!g.cells[i].dug && dug.every((d) => d.num === 0 || cheb(d.r, d.c, r, c) >= d.num));
  }
  // máy dò báo 0: cả vùng 3×3 không có kho báu
  const scans = g.scans.map((s) => ({ ...s, k: g.treasuresIn3x3(s.r, s.c) }));
  for (const s of scans) {
    if (s.k > 0) continue;
    for (let i = 0; i < N; i++) if (cheb(s.r, s.c, Math.floor(i / n), i % n) <= 1) possible[i] = false;
  }
  const score = new Array<number>(N).fill(0);
  let sure = -1;
  let smallest: number[] = [];
  for (const d of dug) {
    if (d.num === 0) continue;
    const ring: number[] = [];
    for (let i = 0; i < N; i++) if (possible[i] && cheb(d.r, d.c, Math.floor(i / n), i % n) === d.num) ring.push(i);
    if (!ring.length) continue;
    for (const i of ring) score[i] += 1 / ring.length;
    if (ring.length === 1) sure = ring[0];
    if (!smallest.length || ring.length < smallest.length) smallest = ring;
  }
  for (const s of scans) {
    if (s.k <= 0) continue;
    const zone: number[] = [];
    for (let i = 0; i < N; i++) if (possible[i] && cheb(s.r, s.c, Math.floor(i / n), i % n) <= 1) zone.push(i);
    for (const i of zone) score[i] += Math.min(1, s.k / zone.length);
    if (zone.length === 1) sure = zone[0];
  }
  // nguy cơ bẫy: ô kề một hố không có đầu lâu là an toàn; còn lại lấy tỉ lệ bẫy / ô chưa đào quanh hố
  const risk = new Array<number>(N).fill(0.12);
  const safe = new Array<boolean>(N).fill(false);
  for (const d of dug) {
    const around: number[] = [];
    for (let i = 0; i < N; i++) if (!g.cells[i].dug && cheb(d.r, d.c, Math.floor(i / n), i % n) === 1) around.push(i);
    for (const i of around) {
      if (d.traps === 0) safe[i] = true;
      else risk[i] = Math.max(risk[i], d.traps / around.length);
    }
  }
  for (let i = 0; i < N; i++) if (safe[i]) risk[i] = 0;
  return { dug, possible, score, risk, sure, smallest };
}

type Act = { type: "dig" | "scan"; i: number } | { type: "stop" } | { type: "arm" } | { type: "wait" };

function decide(g: DigGame, p: Profile, rng: Rng, memo: { scanAt: number }): Act {
  const n = g.n;
  const N = n * n;
  const open: number[] = [];
  for (let i = 0; i < N; i++) if (!g.cells[i].dug && !g.cells[i].flag) open.push(i);
  if (!open.length) return { type: "stop" };
  if (g.scanArmed) return { type: "scan", i: memo.scanAt };
  const roll = rng.next();
  const mode = roll < p.full ? "full" : roll < p.full + p.ring ? "ring" : "random";
  if (g.digsUsed === 0) {
    const mid = Math.floor(n / 2);
    return { type: "dig", i: mode === "random" ? rng.pick(open) : mid * n + mid };
  }
  const a = analyse(g);
  if (g.foundChest && p.stopLeft >= 0 && g.digsLeft <= p.stopLeft && a.sure < 0) return { type: "stop" };
  if (mode === "random") return { type: "dig", i: rng.pick(open) };
  if (mode === "ring") {
    // chỉ nhìn con số của hố vừa đào gần đây nhất: đào đại một ô chưa đào trên vòng của nó
    const last = a.dug.filter((d) => d.num > 0).sort((x, y) => g.cells[x.r * n + x.c].openT - g.cells[y.r * n + y.c].openT)[0];
    const ring = last ? open.filter((i) => cheb(last.r, last.c, Math.floor(i / n), i % n) === last.num) : [];
    return { type: "dig", i: ring.length ? rng.pick(ring) : rng.pick(open) };
  }
  if (a.sure >= 0) return { type: "dig", i: a.sure };
  const careful = rng.chance(p.trapSense);
  // máy dò: chia đôi cái vòng nhỏ nhất khi nó vẫn còn mơ hồ
  if (p.scanner && g.scansLeft > 0 && a.smallest.length >= 4) {
    let best = -1;
    let bestGap = 99;
    for (let i = 0; i < N; i++) {
      if (g.scans.some((s) => s.r * n + s.c === i)) continue;
      const cover = a.smallest.filter((j) => cheb(Math.floor(i / n), i % n, Math.floor(j / n), j % n) <= 1).length;
      const gap = Math.abs(cover - a.smallest.length / 2);
      if (cover > 0 && cover < a.smallest.length && gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    if (best >= 0) {
      memo.scanAt = best;
      return { type: "arm" };
    }
  }
  let pick = -1;
  let top = -1e9;
  for (const i of open) {
    if (!a.possible[i]) continue;
    const v = a.score[i] - (careful ? a.risk[i] * 0.9 : 0) + rng.next() * 0.02;
    if (v > top) {
      top = v;
      pick = i;
    }
  }
  if (pick < 0) pick = rng.pick(open);
  return { type: "dig", i: pick };
}

function playBot(seed: number, tier: number, p: Profile, each?: (g: DigGame) => void) {
  const g = new DigGame(testEnv(seed, tier));
  const rng = new Rng(seed * 7919 + 17 + tier);
  const memo = { scanAt: 0 };
  let wait = 0.2;
  const secs = runMini(g, (game, inp, _t, dt) => {
    if (each) each(game);
    wait -= dt;
    if (wait > 0 || game.reason) return;
    wait = 0.45;
    const act = decide(game, p, rng, memo);
    if (act.type === "stop") inp.actionP = true;
    else if (act.type === "arm") inp.altP = true;
    else if (act.type === "dig" || act.type === "scan") {
      const c = game.center(Math.floor(act.i / game.n), act.i % game.n);
      inp.mx = c.x;
      inp.my = c.y;
      inp.downP = true;
    }
  }, 400);
  return { g, out: g.outcome(), secs };
}

const pct = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
const median = (a: number[]) => pct(a, 0.5);

/* ---------------------------------- kiểm thử --------------------------------- */

describe("Đào Kho Báu", () => {
  beforeAll(() => {
    // drawGlow dựng sprite bằng canvas phụ: cho nó một document giả trong môi trường node
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx() }) });
  });

  it("gieo đúng số kho báu, cổ vật và bẫy theo độ khó", () => {
    const relicSeen = [new Set<number>(), new Set<number>(), new Set<number>()];
    for (let tier = 0; tier < 3; tier++) {
      const cfg = DIG_TIERS[tier];
      for (let seed = 1; seed <= 200; seed++) {
        const g = new DigGame(testEnv(seed, tier));
        const count = (k: DigKind) => g.cells.filter((c) => c.kind === k).length;
        expect(g.n).toBe(cfg.n);
        expect(g.cells.length).toBe(cfg.n * cfg.n);
        expect(g.digsLeft).toBe(cfg.digs);
        expect(count("chest")).toBe(1);
        expect(count("trap")).toBe(cfg.traps);
        const small = count("coins") + count("herbs") + count("tablet");
        expect(small).toBeGreaterThanOrEqual(2);
        expect(small).toBeLessThanOrEqual(3);
        expect(small).toBe(g.smallTotal);
        expect(count("relic")).toBe(g.relicTotal);
        relicSeen[tier].add(count("relic"));
        // đá cường hoá chỉ nằm trong rương chính, và không có ở độ khó Dễ
        for (const c of g.cells) if (c.kind !== "chest" || tier === 0) expect(c.enh).toBe(0);
      }
    }
    expect([...relicSeen[0]].sort()).toEqual([0, 1]);
    expect([...relicSeen[1]].sort()).toEqual([0, 1]);
    expect([...relicSeen[2]].sort()).toEqual([1, 2]);
  });

  it("cùng seed và cùng input cho cùng kết quả", () => {
    for (let tier = 0; tier < 3; tier++) {
      const a = playBot(31 + tier, tier, PROFILES[3]);
      const b = playBot(31 + tier, tier, PROFILES[3]);
      expect(a.out).toEqual(b.out);
      expect(a.g.cells.map((c) => `${c.kind}${c.dug ? 1 : 0}`)).toEqual(b.g.cells.map((c) => `${c.kind}${c.dug ? 1 : 0}`));
      expect(a.secs).toBe(b.secs);
    }
    expect(playBot(5, 0, PROFILES[3]).g.cells.map((c) => c.kind)).not.toEqual(playBot(6, 0, PROFILES[3]).g.cells.map((c) => c.kind));
  });

  it("không bấm gì vẫn tự kết thúc", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new DigGame(testEnv(3, tier));
      const secs = runMini(g, () => {}, 300);
      expect(g.done).toBe(true);
      expect(secs).toBeGreaterThan(DIG_IDLE);
      expect(secs).toBeLessThan(DIG_IDLE + 5);
      const out = g.outcome();
      expect(out.success).toBe(false);
      expect(out.score).toBe(0);
      expect(out.events).toEqual([{ type: "treasure", n: 0 }]);
    }
  });

  it("nhát đào đầu tiên không bao giờ trúng bẫy", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (let seed = 1; seed <= 220; seed++) {
        const probe = new DigGame(testEnv(seed, tier));
        const traps = probe.cells.map((c, i) => (c.kind === "trap" ? i : -1)).filter((i) => i >= 0);
        // thử nhắm thẳng vào từng ô đang là bẫy
        const i = traps[seed % traps.length];
        const g = new DigGame(testEnv(seed, tier));
        const treasuresBefore = g.cells.map((c) => (isTreasure(c) ? c.kind : ""));
        clickCell(g, Math.floor(i / g.n), i % g.n);
        expect(g.digsUsed).toBe(1);
        expect(g.trapsHit).toBe(0);
        expect(g.cells[i].dug).toBe(true);
        expect(g.cells[i].kind).toBe("empty");
        expect(g.digsLeft).toBe(DIG_TIERS[tier].digs - 1);
        expect(g.cells.filter((c) => c.kind === "trap").length).toBe(DIG_TIERS[tier].traps);
        expect(g.cells.map((c) => (isTreasure(c) ? c.kind : ""))).toEqual(treasuresBefore);
        checkShown(g);
      }
    }
  });

  it("con số và số bẫy hiển thị luôn đúng với phép đo Chebyshev đã công bố", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (let seed = 1; seed <= 70; seed++) {
        let last = -1;
        // xen kẽ bot suy luận và bot đào bừa để đi qua nhiều tình huống (trúng bẫy, tìm thấy kho báu...)
        playBot(seed, tier, seed % 2 ? PROFILES[4] : RANDOM, (g) => {
          if (g.digsUsed !== last) {
            last = g.digsUsed;
            checkShown(g);
          }
        });
      }
    }
  });

  it("tìm thấy kho báu thì các con số được tính lại", () => {
    const g = new DigGame(testEnv(11, 0));
    const n = g.n;
    const firstEmpty = g.cells.findIndex((c) => c.kind === "empty");
    clickCell(g, Math.floor(firstEmpty / n), firstEmpty % n);
    const before = g.shown(Math.floor(firstEmpty / n), firstEmpty % n);
    // đào kho báu gần nhất: con số của ô kia phải chuyển sang kho báu kế tiếp
    let near = -1;
    g.cells.forEach((c, i) => {
      if (isTreasure(c) && cheb(Math.floor(firstEmpty / n), firstEmpty % n, Math.floor(i / n), i % n) === before?.num) near = i;
    });
    expect(near).toBeGreaterThanOrEqual(0);
    step(g, () => {}, 30);
    clickCell(g, Math.floor(near / n), near % n);
    const after = g.shown(Math.floor(firstEmpty / n), firstEmpty % n);
    expect(after).toEqual(truth(g, Math.floor(firstEmpty / n), firstEmpty % n));
    expect(after!.num).toBeGreaterThanOrEqual(before!.num);
    checkShown(g);
  });

  it("cờ chặn đào nhầm, chuột phải cắm và gỡ", () => {
    const g = new DigGame(testEnv(4, 1));
    clickCell(g, 2, 3, true);
    expect(g.cells[2 * g.n + 3].flag).toBe(true);
    clickCell(g, 2, 3);
    expect(g.cells[2 * g.n + 3].dug).toBe(false);
    expect(g.digsUsed).toBe(0);
    expect(g.digsLeft).toBe(DIG_TIERS[1].digs);
    clickCell(g, 2, 3, true);
    expect(g.cells[2 * g.n + 3].flag).toBe(false);
    clickCell(g, 2, 3);
    expect(g.cells[2 * g.n + 3].dug).toBe(true);
    expect(g.digsUsed).toBe(1);
    // ô đã đào: không cắm cờ được, bấm lại không tốn lượt
    clickCell(g, 2, 3, true);
    expect(g.cells[2 * g.n + 3].flag).toBe(false);
    clickCell(g, 2, 3);
    expect(g.digsUsed).toBe(1);
    // bấm ra ngoài lưới không làm gì
    step(g, (inp) => {
      inp.mx = 40;
      inp.my = 40;
      inp.downP = true;
    });
    expect(g.digsUsed).toBe(1);
  });

  it("máy dò: E bật, cú bấm kế tiếp quét 3×3, không tốn lượt đào, tối đa 3 lần", () => {
    const g = new DigGame(testEnv(9, 2));
    const n = g.n;
    const count = (r: number, c: number) => g.cells.filter((cell, i) => isTreasure(cell) && !cell.dug && cheb(r, c, Math.floor(i / n), i % n) <= 1).length;
    const spots: [number, number][] = [[1, 1], [3, 3], [5, 5], [1, 5]];
    for (let k = 0; k < 3; k++) {
      step(g, (inp) => (inp.altP = true));
      expect(g.scanArmed).toBe(true);
      clickCell(g, spots[k][0], spots[k][1]);
      expect(g.scanArmed).toBe(false);
      expect(g.scansLeft).toBe(2 - k);
      expect(g.scans.length).toBe(k + 1);
      expect(g.treasuresIn3x3(spots[k][0], spots[k][1])).toBe(count(spots[k][0], spots[k][1]));
      expect(g.cells[spots[k][0] * n + spots[k][1]].dug).toBe(false);
    }
    expect(g.digsUsed).toBe(0);
    expect(g.digsLeft).toBe(DIG_TIERS[2].digs);
    // hết lượt quét: E không bật được nữa, cú bấm trở lại là đào
    step(g, (inp) => (inp.altP = true));
    expect(g.scanArmed).toBe(false);
    // E bật rồi E tắt
    const h = new DigGame(testEnv(9, 0));
    step(h, (inp) => (inp.altP = true));
    step(h, (inp) => (inp.altP = true));
    expect(h.scanArmed).toBe(false);
    expect(h.scansLeft).toBe(3);
    expect(h.scan(2, 2)).toBe(h.treasuresIn3x3(2, 2));
    expect(h.scansLeft).toBe(2);
    // quét lại đúng tâm cũ không tốn thêm lượt quét
    h.scan(2, 2);
    expect(h.scansLeft).toBe(2);
  });

  it("trúng bẫy: mất thêm 2 lượt, trừ điểm, ván vẫn tiếp tục", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new DigGame(testEnv(21, tier));
      const n = g.n;
      const chest = g.cells.findIndex((c) => c.kind === "chest");
      clickCell(g, Math.floor(chest / n), chest % n);
      const score = g.score;
      const trap = g.cells.findIndex((c) => c.kind === "trap");
      clickCell(g, Math.floor(trap / n), trap % n);
      expect(g.trapsHit).toBe(1);
      expect(g.digsLeft).toBe(DIG_TIERS[tier].digs - 2 - 2);
      expect(g.score).toBe(score + Math.round(DIG_SCORE.trap * DIG_TIERS[tier].mult));
      expect(g.reason).toBeNull();
      expect(g.done).toBe(false);
    }
  });

  it("Space: có rương chính thì dừng ngay, chưa có thì phải bấm hai lần", () => {
    const g = new DigGame(testEnv(8, 0));
    step(g, (inp) => (inp.actionP = true));
    expect(g.reason).toBeNull();
    expect(g.confirmT).toBeGreaterThan(0);
    step(g, () => {}, 30);
    step(g, (inp) => (inp.actionP = true));
    expect(g.reason).toBe("stop");
    runMini(g, () => {}, 10);
    expect(g.done).toBe(true);
    expect(g.outcome().success).toBe(false);
    // lời xác nhận hết hạn thì phải bấm lại từ đầu
    const k = new DigGame(testEnv(8, 0));
    step(k, (inp) => (inp.actionP = true));
    step(k, () => {}, 60 * 4);
    step(k, (inp) => (inp.actionP = true));
    expect(k.reason).toBeNull();

    const h = new DigGame(testEnv(8, 0));
    const chest = h.cells.findIndex((c) => c.kind === "chest");
    clickCell(h, Math.floor(chest / h.n), chest % h.n);
    expect(h.foundChest).toBe(true);
    const before = h.score;
    step(h, (inp) => (inp.actionP = true));
    expect(h.reason).toBe("stop");
    expect(h.score).toBe(before + (DIG_TIERS[0].digs - 1) * DIG_SCORE.left);
    runMini(h, () => {}, 10);
    expect(h.outcome().success).toBe(true);
  });

  it("tìm hết mọi kho báu hoặc hết lượt thì kết thúc", () => {
    const g = new DigGame(testEnv(2, 1));
    g.cells.forEach((c, i) => {
      if (isTreasure(c)) clickCell(g, Math.floor(i / g.n), i % g.n);
    });
    expect(g.reason).toBe("all");
    expect(g.treasuresLeft).toBe(0);
    const out = g.outcome();
    expect(out.success).toBe(true);
    expect(out.events).toEqual([{ type: "treasure", n: 1 + g.smallTotal }]);
    expect(out.detail).toEqual({ relics: g.relicTotal });
    runMini(g, () => {}, 10);
    expect(g.done).toBe(true);

    const h = new DigGame(testEnv(2, 1));
    h.cells.forEach((c, i) => {
      if (c.kind === "empty" && !h.reason) clickCell(h, Math.floor(i / h.n), i % h.n);
    });
    expect(h.reason).toBe("out");
    expect(h.digsLeft).toBe(0);
    expect(h.outcome().success).toBe(false);
    expect(h.outcome().score).toBe(0);
  });

  it("finishEarly chốt ngay và giữ thành quả", () => {
    const g = new DigGame(testEnv(14, 1));
    const n = g.n;
    const chest = g.cells.findIndex((c) => c.kind === "chest");
    const coins = g.cells.findIndex((c) => c.kind === "coins" || c.kind === "herbs" || c.kind === "tablet");
    clickCell(g, Math.floor(chest / n), chest % n);
    clickCell(g, Math.floor(coins / n), coins % n);
    const m = DIG_TIERS[1].mult;
    g.finishEarly();
    expect(g.done).toBe(true);
    const out = g.outcome();
    expect(out.success).toBe(true);
    expect(out.score).toBe(Math.round(DIG_SCORE.chest * m) + Math.round(DIG_SCORE.small * m) + Math.round((DIG_TIERS[1].digs - 2) * DIG_SCORE.left * m));
    expect(out.gold).toBe(g.cells[chest].gold + g.cells[coins].gold);
    expect(out.events).toEqual([{ type: "treasure", n: 2 }]);
    // gọi lại không cộng thêm gì
    g.finishEarly();
    expect(g.outcome()).toEqual(out);
    // chốt khi chưa làm gì
    const h = new DigGame(testEnv(14, 1));
    h.finishEarly();
    expect(h.done).toBe(true);
    expect(h.outcome().score).toBe(0);
    expect(h.outcome().success).toBe(false);
  });

  it("phần thưởng hợp lệ và nằm trong khoảng kinh tế", () => {
    const easySilver: { gold: number; herb: number; rune: number }[] = [];
    for (let tier = 0; tier < 3; tier++) {
      for (let seed = 1; seed <= 120; seed++) {
        for (const p of [PROFILES[1], PROFILES[4]]) {
          const { g, out } = playBot(seed, tier, p);
          expect(out.stats.length).toBeGreaterThanOrEqual(3);
          expect(out.stats.length).toBeLessThanOrEqual(5);
          const loot = out.loot ?? {};
          for (const k of Object.keys(loot)) expect(MAT_IDS).toContain(k);
          for (const k of Object.keys(loot)) expect(["herb", "rune_fragment", "enh_stone"]).toContain(k);
          for (const v of Object.values(loot)) expect(Number.isInteger(v) && (v as number) > 0).toBe(true);
          expect(out.gold ?? 0).toBeGreaterThanOrEqual(0);
          expect(out.gold ?? 0).toBeLessThanOrEqual(DIG_CAP.gold);
          expect(loot.herb ?? 0).toBeLessThanOrEqual(DIG_CAP.herb);
          expect(loot.rune_fragment ?? 0).toBeLessThanOrEqual(DIG_CAP.rune);
          expect(loot.enh_stone ?? 0).toBeLessThanOrEqual(DIG_CAP.enh);
          if (tier === 0 || !out.success) expect(loot.enh_stone ?? 0).toBe(0);
          expect(out.success).toBe(g.foundChest);
          expect(out.events).toEqual([{ type: "treasure", n: (g.foundChest ? 1 : 0) + g.foundSmall }]);
          const relics = (out.detail as { relics: number }).relics;
          expect(relics).toBe(g.foundRelics);
          expect(relics).toBeGreaterThanOrEqual(0);
          expect(relics).toBeLessThanOrEqual(2);
          if (tier === 0 && out.success) easySilver.push({ gold: out.gold ?? 0, herb: loot.herb ?? 0, rune: loot.rune_fragment ?? 0 });
        }
      }
    }
    // Dễ, lượt có rương chính (≈ hạng Bạc trở lên): vàng 60–200, thảo dược 1–3, mảnh cổ ngữ 0–2
    expect(easySilver.length).toBeGreaterThan(100);
    for (const e of easySilver) {
      expect(e.gold).toBeGreaterThanOrEqual(60);
      expect(e.gold).toBeLessThanOrEqual(200);
      expect(e.herb).toBeGreaterThanOrEqual(1);
      expect(e.herb).toBeLessThanOrEqual(3);
      expect(e.rune).toBeLessThanOrEqual(2);
    }
    // đá cường hoá: chỉ từ rương chính ở Thường (~35%) và Khó (~60%)
    for (const [tier, lo, hi] of [[1, 0.24, 0.46], [2, 0.48, 0.72]] as const) {
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) n += new DigGame(testEnv(seed, tier)).cells.find((c) => c.kind === "chest")!.enh;
      expect(n / 400).toBeGreaterThan(lo);
      expect(n / 400).toBeLessThan(hi);
    }
  });

  it("bot suy luận tìm rương chính tốt hơn hẳn bot đào bừa", () => {
    const rows: string[] = [];
    for (let tier = 0; tier < 3; tier++) {
      let smart = 0;
      let dumb = 0;
      let smartScore = 0;
      let dumbScore = 0;
      const N = 220;
      for (let seed = 1; seed <= N; seed++) {
        const a = playBot(seed, tier, PROFILES[4]).out;
        const b = playBot(seed, tier, RANDOM).out;
        smart += a.success ? 1 : 0;
        dumb += b.success ? 1 : 0;
        smartScore += a.score;
        dumbScore += b.score;
      }
      rows.push(`độ khó ${tier}: suy luận ${(smart / N * 100).toFixed(0)}% (TB ${(smartScore / N).toFixed(0)} điểm) | đào bừa ${(dumb / N * 100).toFixed(0)}% (TB ${(dumbScore / N).toFixed(0)} điểm)`);
      expect(smart / N).toBeGreaterThan(0.8);
      expect(smart / N - dumb / N).toBeGreaterThan(0.3);
      expect(smartScore / N).toBeGreaterThan((dumbScore / N) * 2);
    }
    console.log(`[dig] tỉ lệ tìm thấy rương chính trên 220 seed\n${rows.join("\n")}`);
  });

  it("bảng điểm theo tay nghề (cân bằng ngưỡng hạng)", () => {
    const lines: string[] = [];
    const allMeds: number[][] = [];
    for (let tier = 0; tier < 3; tier++) {
      const meds: number[] = [];
      for (const p of PROFILES) {
        const scores: number[] = [];
        let win = 0;
        let all = 0;
        let traps = 0;
        for (let seed = 1; seed <= 60; seed++) {
          const { g, out } = playBot(seed * 3 + 1, tier, p);
          scores.push(out.score);
          win += out.success ? 1 : 0;
          all += g.reason === "all" ? 1 : 0;
          traps += g.trapsHit;
        }
        meds.push(median(scores));
        lines.push(
          `độ khó ${tier} | ${p.name.padEnd(12)} | min ${String(Math.min(...scores)).padStart(4)} | p25 ${String(pct(scores, 0.25)).padStart(4)} | median ${String(median(scores)).padStart(4)} | p75 ${String(pct(scores, 0.75)).padStart(4)} | max ${String(Math.max(...scores)).padStart(4)}` +
          ` | rương ${Math.round((win / 60) * 100)}% | tìm hết ${Math.round((all / 60) * 100)}% | bẫy/ván ${(traps / 60).toFixed(1)}`,
        );
      }
      allMeds.push(meds);
    }
    console.log(`[dig] điểm bot (60 seed)\n${lines.join("\n")}`);
    for (const meds of allMeds) {
      for (let i = 1; i < meds.length; i++) expect(meds[i]).toBeGreaterThanOrEqual(meds[i - 1]);
      expect(meds[4]).toBeGreaterThan(meds[0] * 1.5);
    }
  });

  it("render không ném lỗi ở mọi giai đoạn của ván", () => {
    const ctx = stubCtx();
    for (let tier = 0; tier < 3; tier++) {
      const g = new DigGame(testEnv(7, tier));
      // màn xem trước: chưa update lần nào
      expect(() => g.render(ctx, VIEW, 0)).not.toThrow();
      const n = g.n;
      clickCell(g, 0, 0, true);
      step(g, (inp) => (inp.altP = true));
      expect(() => g.render(ctx, TALL, 0.5)).not.toThrow();
      clickCell(g, 2, 2);
      let t = 1;
      g.cells.forEach((c, i) => {
        if (g.reason) return;
        if (c.kind === "trap" && g.trapsHit > 0) return;
        if (i % 2 === 0 || isTreasure(c)) clickCell(g, Math.floor(i / n), i % n);
        step(g, (inp) => {
          const p = g.center(Math.floor(i / n), i % n);
          inp.mx = p.x;
          inp.my = p.y;
        }, 6);
        t += 0.1;
        expect(() => g.render(ctx, i % 3 === 0 ? WIDE : VIEW, t)).not.toThrow();
      });
      step(g, (inp) => (inp.actionP = true));
      step(g, (inp) => (inp.actionP = true));
      expect(() => g.render(ctx, VIEW, t + 0.2)).not.toThrow();
      runMini(g, () => {}, 30);
      expect(g.done).toBe(true);
      expect(() => g.render(ctx, TALL, t + 3)).not.toThrow();
    }
  });
});
