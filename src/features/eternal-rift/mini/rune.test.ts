import { beforeAll, describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import type { Ctx } from "../render/draw";
import { RUNE_HINTS, RUNE_SCORE, RUNE_TIERS, RUNE_TIME, RuneGame } from "./rune";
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

const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];

/** Xoay mặt nạ sang phải k lần, viết độc lập với code của trò chơi (dời từng bit một). */
function turn(mask: number, k: number) {
  let m = mask;
  for (let i = 0; i < k; i++) {
    let out = 0;
    for (let d = 0; d < 4; d++) if (m & (1 << d)) out |= 1 << ((d + 1) % 4);
    m = out;
  }
  return m;
}

const popcount = (m: number) => [0, 1, 2, 3].filter((d) => m & (1 << d)).length;

/** Chu kỳ đối xứng tính bằng cách thử xoay. */
const period = (base: number) => [1, 2, 4].find((p) => turn(base, p) === base) ?? 4;

/** BFS độc lập: phiến nào có năng lượng với các góc xoay `rots` (mặc định là góc hiện tại). */
function flow(g: RuneGame, rots?: number[]) {
  const n = g.n;
  const mask = (i: number) => turn(g.tiles[i].base, rots ? rots[i] : g.tiles[i].rot);
  const on = g.tiles.map((t) => t.source);
  const depth: number[] = g.tiles.map((t) => (t.source ? 0 : -1));
  const q = g.tiles.map((t, i) => (t.source ? i : -1)).filter((i) => i >= 0);
  for (let h = 0; h < q.length; h++) {
    const a = q[h];
    for (let d = 0; d < 4; d++) {
      if (!(mask(a) & (1 << d))) continue;
      const r = Math.floor(a / n) + DR[d];
      const c = (a % n) + DC[d];
      if (r < 0 || c < 0 || r >= n || c >= n) continue;
      const b = r * n + c;
      if (on[b] || !(mask(b) & (1 << ((d + 2) % 4)))) continue;
      on[b] = true;
      depth[b] = depth[a] + 1;
      q.push(b);
    }
  }
  return { on, depth };
}

/** Par tính độc lập: thẳng chu kỳ 2, chữ thập chu kỳ 1, xoay được cả hai chiều. */
function parOf(g: RuneGame) {
  let s = 0;
  for (const t of g.tiles) {
    const p = period(t.base);
    const k = t.rot % p;
    s += Math.min(k, p - k);
  }
  return s;
}

function step(g: RuneGame, set: (inp: MiniInput) => void = () => {}, n = 1) {
  const inp = emptyMiniInput();
  for (let i = 0; i < n; i++) {
    clearEdges(inp);
    if (i === 0) set(inp);
    g.update(1 / 60, inp);
  }
}

const click = (g: RuneGame, i: number, right = false) =>
  step(g, (inp) => {
    const p = g.tileCenter(i);
    inp.mx = p.x;
    inp.my = p.y;
    if (right) inp.rightP = true;
    else inp.downP = true;
  });

/** Hướng xoay ngắn nhất đưa phiến về lời giải: 1 phải, −1 trái, 0 nếu đã đúng. */
function bestDir(g: RuneGame, i: number): 1 | -1 | 0 {
  const t = g.tiles[i];
  const p = period(t.base);
  const k = t.rot % p;
  if (k === 0) return 0;
  return p === 4 && k === 1 ? -1 : 1;
}

/* ----------------------------------- bot ----------------------------------- */

interface Skill {
  name: string;
  /** Giây suy nghĩ cho mỗi lượt xoay. */
  think: number;
  /** Giây đọc bảng trước lượt đầu tiên. */
  study: number;
  /** Xác suất một lượt xoay bị phí (xoay nhầm chiều, đụng phiến đang đúng). */
  waste: number;
  /** Sửa từ ngọn về gốc để dồn nhiều ấn sáng cùng lúc (phản ứng dây chuyền). */
  far: boolean;
}

const SKILLS: Skill[] = [
  { name: "mới chơi", think: 3.4, study: 9, waste: 0.28, far: false },
  { name: "bình thường", think: 2.4, study: 6, waste: 0.16, far: false },
  { name: "khá", think: 1.6, study: 4, waste: 0.08, far: false },
  { name: "giỏi", think: 1.0, study: 3, waste: 0.03, far: true },
  { name: "hoàn hảo", think: 0.55, study: 1.5, waste: 0, far: true },
];

function playBot(seed: number, tier: number, p: Skill, each?: (g: RuneGame) => void) {
  const g = new RuneGame(testEnv(seed, tier));
  const rng = new Rng(seed * 104729 + 7 + tier);
  const sol = flow(g, g.tiles.map(() => 0)).depth;
  let wait = p.study;
  const secs = runMini(g, (game, inp, _t, dt) => {
    if (each) each(game);
    wait -= dt;
    if (wait > 0 || game.reason) return;
    wait = p.think * rng.range(0.7, 1.3);
    const free = game.tiles.map((t, i) => (!t.locked && !t.hinted && period(t.base) > 1 ? i : -1)).filter((i) => i >= 0);
    const wrong = free.filter((i) => bestDir(game, i) !== 0);
    if (!wrong.length) return;
    // không còn đủ lượt để giải: cầu cứu gợi ý
    if (game.movesLeft < game.par && game.hintsLeft > 0) {
      inp.altP = true;
      return;
    }
    let i: number;
    let dir: 1 | -1;
    if (rng.chance(p.waste)) {
      i = rng.pick(free);
      const d = bestDir(game, i);
      dir = d === 0 ? 1 : (-d as 1 | -1);
    } else {
      i = wrong.reduce((a, b) => ((p.far ? sol[b] > sol[a] : sol[b] < sol[a]) ? b : a));
      dir = bestDir(game, i) as 1 | -1;
    }
    const c = game.tileCenter(i);
    inp.mx = c.x;
    inp.my = c.y;
    if (dir > 0) inp.downP = true;
    else inp.rightP = true;
  }, 400);
  return { g, out: g.outcome(), secs };
}

const pct = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];

/* ---------------------------------- kiểm thử --------------------------------- */

describe("Giải Cổ Ngữ", () => {
  beforeAll(() => {
    // drawGlow dựng sprite bằng canvas phụ: cho nó một document giả trong môi trường node
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx() }) });
  });

  it("mọi bảng đều giải được: đặt lại góc lời giải thì mọi ấn sáng, par ≤ giới hạn lượt", () => {
    const sources = [new Set<number>(), new Set<number>(), new Set<number>()];
    const sealRange = [[99, 0], [99, 0], [99, 0]];
    let exact = 0;
    for (let tier = 0; tier < 3; tier++) {
      const cfg = RUNE_TIERS[tier];
      for (let seed = 1; seed <= 230; seed++) {
        const g = new RuneGame(testEnv(seed, tier));
        const n = g.n;
        expect(n).toBe(cfg.n);
        expect(g.tiles.length).toBe(n * n);
        // lời giải là một rừng cây khung: cạnh nào cũng có rãnh ở cả hai phía, và phủ kín lưới
        let edges = 0;
        g.tiles.forEach((t, i) => {
          expect(t.base).toBeGreaterThan(0);
          for (let d = 0; d < 4; d++) {
            if (!(t.base & (1 << d))) continue;
            const r = Math.floor(i / n) + DR[d];
            const c = (i % n) + DC[d];
            expect(r >= 0 && c >= 0 && r < n && c < n).toBe(true);
            expect(g.tiles[r * n + c].base & (1 << ((d + 2) % 4))).toBeTruthy();
            edges++;
          }
        });
        const srcCount = g.tiles.filter((t) => t.source).length;
        sources[tier].add(srcCount);
        expect(edges / 2).toBe(n * n - srcCount);
        const solved = flow(g, g.tiles.map(() => 0));
        expect(solved.on.every(Boolean)).toBe(true);
        // ấn cổ = mọi nút lá không phải nguồn
        g.tiles.forEach((t) => expect(t.seal).toBe(popcount(t.base) === 1 && !t.source));
        const seals = g.tiles.filter((t) => t.seal).length;
        expect(seals).toBe(g.sealCount);
        expect(seals).toBeGreaterThanOrEqual(1);
        sealRange[tier][0] = Math.min(sealRange[tier][0], seals);
        sealRange[tier][1] = Math.max(sealRange[tier][1], seals);
        // par có tính đối xứng, và nằm trong giới hạn lượt
        expect(g.par0).toBe(parOf(g));
        expect(g.par).toBe(parOf(g));
        expect(g.par0).toBeGreaterThan(0);
        expect(g.moveLimit).toBe(g.par0 + cfg.spare);
        expect(g.par0).toBeLessThanOrEqual(g.moveLimit);
        expect(g.movesLeft).toBe(g.moveLimit);
        // bảng xáo chưa giải sẵn
        expect(flow(g).on.every((on, i) => on || !g.tiles[i].seal)).toBe(false);
        // khoá vàng: đúng số lượng, đã ở đúng hướng
        const locks = g.tiles.filter((t) => t.locked);
        expect(locks.length).toBe(cfg.locks);
        for (const t of locks) expect(t.rot).toBe(0);
        // đi đúng par lượt qua input thật thì giải xong
        let guard = 0;
        while (!g.reason && guard++ < 200) {
          const i = g.tiles.findIndex((_, k) => bestDir(g, k) !== 0);
          expect(i).toBeGreaterThanOrEqual(0);
          click(g, i, bestDir(g, i) < 0);
        }
        expect(g.reason).toBe("solved");
        // hiếm khi có lối tắt ngoài cây lời giải: xong sớm hơn par, không bao giờ muộn hơn
        expect(g.moves).toBeLessThanOrEqual(g.par0);
        expect(g.movesLeft).toBeGreaterThanOrEqual(cfg.spare);
        if (g.moves === g.par0) exact++;
        expect(g.tiles.filter((t) => t.seal).every((t) => t.powered)).toBe(true);
      }
    }
    expect(exact).toBeGreaterThan(3 * 230 * 0.97);
    expect([...sources[0]]).toEqual([1]);
    expect([...sources[1]]).toEqual([1]);
    expect([...sources[2]].sort()).toEqual([1, 2]);
    console.log(`[rune] số ấn cổ theo độ khó (min–max): ${sealRange.map((r) => r.join("–")).join(" | ")}`);
  });

  it("cùng seed và cùng input cho cùng kết quả", () => {
    for (let tier = 0; tier < 3; tier++) {
      const a = playBot(17 + tier, tier, SKILLS[2]);
      const b = playBot(17 + tier, tier, SKILLS[2]);
      expect(a.out).toEqual(b.out);
      expect(a.secs).toBe(b.secs);
      expect(a.g.tiles.map((t) => t.rot)).toEqual(b.g.tiles.map((t) => t.rot));
    }
    const x = new RuneGame(testEnv(3, 1)).tiles.map((t) => `${t.base}:${t.rot}`);
    const y = new RuneGame(testEnv(4, 1)).tiles.map((t) => `${t.base}:${t.rot}`);
    expect(x).not.toEqual(y);
  });

  it("không bấm gì vẫn tự kết thúc khi hết giờ", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new RuneGame(testEnv(5, tier));
      const secs = runMini(g, () => {}, 400);
      expect(g.done).toBe(true);
      expect(g.reason).toBe("time");
      expect(secs).toBeGreaterThan(RUNE_TIME);
      expect(secs).toBeLessThan(RUNE_TIME + 4);
      const out = g.outcome();
      expect(out.success).toBe(false);
      expect(out.score).toBe(0);
      expect(out.events).toEqual([]);
      expect(out.loot).toBeUndefined();
      expect(out.gold).toBeUndefined();
    }
  });

  it("chuột trái xoay phải, chuột phải xoay trái, khoá vàng không xoay được", () => {
    const g = new RuneGame(testEnv(12, 1));
    const i = g.tiles.findIndex((t) => !t.locked && period(t.base) === 4);
    const rot = g.tiles[i].rot;
    const mask = g.maskOf(i);
    click(g, i);
    expect(g.tiles[i].rot).toBe((rot + 1) % 4);
    expect(g.maskOf(i)).toBe(turn(mask, 1));
    expect(g.moves).toBe(1);
    click(g, i, true);
    click(g, i, true);
    expect(g.tiles[i].rot).toBe((rot + 3) % 4);
    expect(g.maskOf(i)).toBe(turn(mask, 3));
    expect(g.moves).toBe(3);
    expect(g.movesLeft).toBe(g.moveLimit - 3);
    const lock = g.tiles.findIndex((t) => t.locked);
    expect(lock).toBeGreaterThanOrEqual(0);
    click(g, lock);
    click(g, lock, true);
    expect(g.tiles[lock].rot).toBe(0);
    expect(g.moves).toBe(3);
    // bấm ra ngoài bảng không tốn lượt
    step(g, (inp) => {
      inp.mx = 60;
      inp.my = 400;
      inp.downP = true;
    });
    expect(g.moves).toBe(3);
    expect(new RuneGame(testEnv(12, 0)).tiles.some((t) => t.locked)).toBe(false);
  });

  it("phiến chữ thập xoay không tốn lượt", () => {
    let found = false;
    for (let seed = 1; seed <= 300 && !found; seed++) {
      const g = new RuneGame(testEnv(seed, 2));
      const i = g.tiles.findIndex((t) => t.base === 15);
      if (i < 0) continue;
      found = true;
      const before = flow(g).on;
      click(g, i);
      expect(g.moves).toBe(0);
      expect(g.movesLeft).toBe(g.moveLimit);
      expect(flow(g).on).toEqual(before);
      expect(g.tiles.map((t) => t.powered)).toEqual(before);
    }
    expect(found).toBe(true);
  });

  it("năng lượng chỉ chảy qua các cạnh khớp ở cả hai phía, và điểm cộng đúng luật", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (let seed = 1; seed <= 40; seed++) {
        const g = new RuneGame(testEnv(seed, tier));
        const m = RUNE_TIERS[tier].mult;
        const rng = new Rng(seed + 99);
        const sol = flow(g, g.tiles.map(() => 0)).depth;
        expect(g.tiles.map((t) => t.powered)).toEqual(flow(g).on);
        // nửa đầu xoay lung tung, sau đó sửa từ ngọn về gốc để tạo dây chuyền
        for (let k = 0; k < 400 && !g.reason; k++) {
          const lit = g.tiles.map((t) => t.everLit);
          const raw = g.raw;
          let i: number;
          let left: boolean;
          if (k < 4) {
            i = rng.int(0, g.tiles.length - 1);
            left = rng.chance(0.5);
          } else {
            const wrong = g.tiles.map((_, j) => j).filter((j) => bestDir(g, j) !== 0);
            i = wrong.reduce((a, b) => (sol[b] > sol[a] ? b : a));
            left = bestDir(g, i) < 0;
          }
          click(g, i, left);
          const f = flow(g);
          expect(g.tiles.map((t) => t.powered)).toEqual(f.on);
          expect(g.tiles.map((t) => t.depth)).toEqual(f.depth);
          const fresh = g.tiles.filter((t, j) => t.everLit && !lit[j]).length;
          let want = fresh * Math.round(RUNE_SCORE.seal * m) + (fresh >= 2 ? Math.round(RUNE_SCORE.chain * (fresh - 1) * m) : 0);
          if (g.reason === "solved") {
            want += Math.round(RUNE_SCORE.solve * m) + Math.round(g.movesLeft * RUNE_SCORE.move * m) + Math.round(RUNE_SCORE.time * m * Math.max(0, 1 - g.t / RUNE_TIERS[tier].fast));
          }
          expect(g.raw - raw).toBe(want);
        }
        expect(g.reason).not.toBeNull();
      }
    }
  });

  it("một lượt xoay thắp nhiều ấn cùng lúc là phản ứng dây chuyền có thưởng", () => {
    let chains = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const far = playBot(seed, 1, SKILLS[4]);
      const near = playBot(seed, 1, { ...SKILLS[4], far: false });
      expect(far.out.success).toBe(true);
      expect(near.out.success).toBe(true);
      if (far.g.bestChain >= 2) chains++;
      expect(far.g.bestChain).toBeGreaterThanOrEqual(near.g.bestChain);
    }
    expect(chains).toBeGreaterThan(50);
  });

  it("hết lượt xoay mà chưa xong là thất bại", () => {
    const g = new RuneGame(testEnv(7, 0));
    // một phiến đang đúng và không dẫn tới ấn nào đang sáng: xoay qua lại cho tới hết lượt
    const i = g.tiles.findIndex((t) => !t.locked && period(t.base) === 4 && !t.source);
    let guard = 0;
    while (!g.reason && guard++ < 200) {
      click(g, i, guard % 2 === 0);
      if (g.reason === "solved") break;
    }
    expect(g.reason).toBe("moves");
    expect(g.movesLeft).toBe(0);
    runMini(g, () => {}, 10);
    expect(g.done).toBe(true);
    const out = g.outcome();
    expect(out.success).toBe(false);
    expect(out.events).toEqual([]);
    // hết lượt rồi thì không xoay thêm được
    const rot = g.tiles[i].rot;
    click(g, i);
    expect(g.tiles[i].rot).toBe(rot);
  });

  it("gợi ý: xoay đúng một phiến đang sai rồi khoá lại, tối đa 3 lần, trừ điểm", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new RuneGame(testEnv(23, tier));
      const m = RUNE_TIERS[tier].mult;
      for (let k = 1; k <= RUNE_HINTS; k++) {
        const par = g.par;
        const wrong = g.tiles.map((_, i) => i).filter((i) => bestDir(g, i) !== 0);
        step(g, (inp) => (inp.altP = true));
        if (g.reason) break;
        const fixed = wrong.filter((i) => bestDir(g, i) === 0);
        expect(fixed.length).toBe(1);
        expect(g.tiles[fixed[0]].hinted).toBe(true);
        expect(g.tiles[fixed[0]].rot).toBe(0);
        expect(g.par).toBeLessThan(par);
        expect(g.hintsLeft).toBe(RUNE_HINTS - k);
        expect(g.hintsUsed).toBe(k);
        expect(g.moves).toBe(0);
        expect(g.tiles.map((t) => t.powered)).toEqual(flow(g).on);
        // phiến đã gợi ý bị khoá
        click(g, fixed[0]);
        expect(g.tiles[fixed[0]].rot).toBe(0);
        expect(g.moves).toBe(0);
      }
      if (g.reason) continue;
      const par = g.par;
      step(g, (inp) => (inp.altP = true));
      expect(g.hintsUsed).toBe(RUNE_HINTS);
      expect(g.par).toBe(par);
      // giải nốt: điểm cuối đã bị trừ đúng 3 gợi ý
      let guard = 0;
      while (!g.reason && guard++ < 200) {
        const i = g.tiles.findIndex((_, k) => bestDir(g, k) !== 0);
        click(g, i, bestDir(g, i) < 0);
      }
      expect(g.reason).toBe("solved");
      // gợi ý trừ vào phần thưởng, không ăn vào điểm của các ấn đã thắp
      expect(g.outcome().score).toBe(Math.round(g.sealPts + Math.max(0, g.bonus + RUNE_HINTS * RUNE_SCORE.hint * m)));
      expect(g.outcome().score).toBe(Math.round(g.raw + RUNE_HINTS * RUNE_SCORE.hint * m));
      expect(g.outcome().score).toBeGreaterThanOrEqual(g.sealPts);
    }
  });

  it("kết quả: rune_solve chỉ khi giải xong, không có loot", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (let seed = 1; seed <= 30; seed++) {
        for (const p of [SKILLS[0], SKILLS[4]]) {
          const { g, out } = playBot(seed, tier, p);
          expect(g.done).toBe(true);
          expect(out.loot).toBeUndefined();
          expect(out.gold).toBeUndefined();
          expect(out.stats.length).toBeGreaterThanOrEqual(3);
          expect(out.stats.length).toBeLessThanOrEqual(5);
          expect(out.success).toBe(g.reason === "solved");
          expect(out.events).toEqual(out.success ? [{ type: "rune_solve", n: 1 }] : []);
          expect(out.score).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(out.score)).toBe(true);
          expect(g.moves).toBeLessThanOrEqual(g.moveLimit);
        }
      }
    }
  });

  it("bot giỏi giải xong với điểm cao hơn hẳn bot kém", () => {
    for (let tier = 0; tier < 3; tier++) {
      let good = 0;
      let bad = 0;
      let wins = 0;
      const N = 40;
      for (let seed = 1; seed <= N; seed++) {
        const a = playBot(seed, tier, SKILLS[4]).out;
        const b = playBot(seed, tier, SKILLS[0]).out;
        expect(a.success).toBe(true);
        wins += a.success ? 1 : 0;
        good += a.score;
        bad += b.score;
      }
      expect(wins).toBe(N);
      expect(good / N).toBeGreaterThan((bad / N) * 1.8);
    }
  });

  it("bảng điểm theo tay nghề (cân bằng ngưỡng hạng)", () => {
    const lines: string[] = [];
    const allMeds: number[][] = [];
    for (let tier = 0; tier < 3; tier++) {
      const meds: number[] = [];
      for (const p of SKILLS) {
        const scores: number[] = [];
        let win = 0;
        let hintsUsed = 0;
        let time = 0;
        for (let seed = 1; seed <= 60; seed++) {
          const { g, out } = playBot(seed * 3 + 2, tier, p);
          scores.push(out.score);
          win += out.success ? 1 : 0;
          hintsUsed += g.hintsUsed;
          time += g.t;
        }
        meds.push(pct(scores, 0.5));
        lines.push(
          `độ khó ${tier} | ${p.name.padEnd(12)} | min ${String(Math.min(...scores)).padStart(4)} | p25 ${String(pct(scores, 0.25)).padStart(4)} | median ${String(pct(scores, 0.5)).padStart(4)} | p75 ${String(pct(scores, 0.75)).padStart(4)} | max ${String(Math.max(...scores)).padStart(4)}` +
          ` | giải xong ${Math.round((win / 60) * 100)}% | gợi ý/ván ${(hintsUsed / 60).toFixed(1)} | ${(time / 60).toFixed(0)} giây`,
        );
      }
      allMeds.push(meds);
    }
    console.log(`[rune] điểm bot (60 seed)\n${lines.join("\n")}`);
    for (const meds of allMeds) {
      for (let i = 1; i < meds.length; i++) expect(meds[i]).toBeGreaterThan(meds[i - 1]);
    }
  });

  it("render không ném lỗi ở mọi giai đoạn của ván", () => {
    const ctx = stubCtx();
    for (let tier = 0; tier < 3; tier++) {
      const g = new RuneGame(testEnv(9, tier));
      // màn xem trước: chưa update lần nào
      expect(() => g.render(ctx, VIEW, 0)).not.toThrow();
      let t = 0.3;
      step(g, (inp) => (inp.altP = true));
      expect(() => g.render(ctx, TALL, t)).not.toThrow();
      let guard = 0;
      while (!g.reason && guard++ < 200) {
        const i = g.tiles.findIndex((_, k) => bestDir(g, k) !== 0);
        click(g, i, bestDir(g, i) < 0);
        step(g, () => {}, 5);
        t += 0.1;
        expect(() => g.render(ctx, guard % 3 === 0 ? WIDE : VIEW, t)).not.toThrow();
      }
      expect(g.reason).toBe("solved");
      step(g, () => {}, 40);
      expect(() => g.render(ctx, VIEW, t + 0.7)).not.toThrow();
      runMini(g, () => {}, 30);
      expect(g.done).toBe(true);
      expect(() => g.render(ctx, TALL, t + 4)).not.toThrow();
      // ván thua
      const h = new RuneGame(testEnv(9, tier));
      const i = h.tiles.findIndex((x) => !x.locked && period(x.base) === 4 && !x.source);
      let n = 0;
      while (!h.reason && n++ < 200) click(h, i, n % 2 === 0);
      step(h, () => {}, 30);
      expect(() => h.render(ctx, VIEW, 5)).not.toThrow();
    }
  });
});
