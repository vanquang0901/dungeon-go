import { describe, expect, it } from "vitest";
import { Rng } from "../core/rng";
import { FISH_BY_ID } from "../meta/collections";
import { MINI_DEFS, rankOf } from "../meta/minigames";
import { FishingGame } from "./fishing";
import { clearEdges, runMini, testEnv } from "./testkit";
import { emptyMiniInput } from "./types";

interface Skill { aim: number; rt: number; sd: number; lag: number; noise: number; lead: number }
const NOVICE: Skill = { aim: 999, rt: 0.52, sd: 0.16, lag: 0.34, noise: 0.1, lead: 0 };
const GREAT: Skill = { aim: 34, rt: 0.28, sd: 0.05, lag: 0.1, noise: 0.02, lead: 0.14 };

/** Bot câu cá: nhắm bóng cá, giật sau `rt` giây, giữ khung theo cá với độ trễ `lag`. */
function play(seed: number, tier: number, sk: Skill, bait = "worm", stopAfter = Infinity) {
  const g = new FishingGame(testEnv(seed, tier, { bait, rod: "bamboo" }));
  const r = new Rng(seed * 7 + 3);
  const inp = emptyMiniInput();
  const dt = 1 / 60;
  let react = -1;
  let wantRelease = 0.3 + r.next() * 1.5;
  let chargeT = 0;
  const hist: number[] = [];
  let prev = "";
  let wasDown = false;
  for (let i = 0; i < 60 * 400 && !g.done; i++) {
    if (g.catches.length >= stopAfter) {
      g.finishEarly();
      break;
    }
    const a = g.ai();
    let down = false;
    if (a.phase !== prev) {
      if (a.phase === "wait") react = -1;
      if (a.phase === "aim") {
        chargeT = 0;
        wantRelease = 0.3 + r.next() * 1.5;
      }
      hist.length = 0;
      prev = a.phase;
    }
    if (a.phase === "aim") down = i % 30 === 0;
    else if (a.phase === "charge") {
      chargeT += dt;
      down = true;
      if (sk.aim > 500) {
        if (chargeT > wantRelease) down = false;
      } else {
        const best = [...a.shadows].sort((p, q) => Number(q.rare) - Number(p.rare) || q.len - p.len)[0];
        if (best && Math.abs(a.landX - best.x) < sk.aim * (0.3 + r.next() * 0.9) && chargeT > 0.15) down = false;
        if (chargeT > 6) down = false;
      }
    } else if (a.phase === "wait") {
      if (a.bite) {
        if (react < 0) react = Math.max(0.12, sk.rt + (r.next() + r.next() - 1) * sk.sd * 1.7);
        react -= dt;
        if (react <= 0 && !wasDown) down = true;
      }
    } else if (a.phase === "reel") {
      hist.push(a.fishPos);
      const k = Math.max(0, hist.length - 1 - Math.round(sk.lag / dt));
      const seen = a.visible ? hist[k] : a.fishPos + (r.next() - 0.5) * (0.1 + sk.noise * 5);
      down = a.framePos + a.frameH * 0.5 + a.frameVel * sk.lead < seen + (r.next() - 0.5) * sk.noise * 2;
    }
    inp.downP = down && !wasDown;
    inp.upP = !down && wasDown;
    inp.down = down;
    wasDown = down;
    g.update(dt, inp);
    clearEdges(inp);
  }
  return g;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

describe("Câu Cá", () => {
  it("một lượt câu kết thúc sau 5 mồi, có điểm và chiến lợi phẩm khớp với số cá", () => {
    const g = play(11, 0, GREAT);
    expect(g.done).toBe(true);
    expect(g.catches.length).toBeGreaterThan(0);
    expect(g.catches.length).toBeLessThanOrEqual(5);
    const out = g.outcome();
    expect(out.score).toBeGreaterThan(0);
    const real = g.catches.filter((c) => FISH_BY_ID[c.id]?.shape !== "boot").length;
    expect(out.events?.find((e) => e.type === "fish")?.n ?? 0).toBe(real);
    expect((out.detail?.catches as unknown[]).length).toBe(g.catches.length);
    if (real > 0) expect(out.loot?.fish_meat ?? 0).toBeGreaterThan(0);
    expect(JSON.stringify(g.outcome())).toBe(JSON.stringify(out));
  });

  it("cá câu được luôn thuộc buổi (độ khó) đang chơi", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (const seed of [2, 3, 4]) {
        for (const c of play(seed, tier, GREAT).catches) expect(FISH_BY_ID[c.id].tiers).toContain(tier);
      }
    }
  });

  it("không làm gì thì lượt chơi tự kết thúc, không có thưởng", () => {
    const g = new FishingGame(testEnv(1, 0, { bait: "worm", rod: "bamboo" }));
    const secs = runMini(g, () => {}, 120);
    expect(g.done).toBe(true);
    expect(secs).toBeLessThan(60);
    const out = g.outcome();
    expect(out.score).toBe(0);
    expect(out.success).toBe(false);
    expect(Object.keys(out.loot ?? {})).toHaveLength(0);
  });

  it("kết thúc sớm giữ lại những con đã câu được", () => {
    const g = play(7, 0, GREAT, "worm", 2);
    expect(g.done).toBe(true);
    expect(g.catches).toHaveLength(2);
    expect(g.outcome().score).toBeGreaterThan(0);
  });

  it("cùng hạt giống và cùng thao tác cho cùng kết quả", () => {
    expect(play(21, 1, GREAT).outcome().score).toBe(play(21, 1, GREAT).outcome().score);
  });

  it("mồi thường không bao giờ ra cá Huyền thoại", () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const c of play(seed, 2, GREAT, "worm").catches) expect(FISH_BY_ID[c.id].rarity).not.toBe("legendary");
    }
  });

  it("điểm phản ánh kỹ năng: người mới quanh hạng Đồng, người chơi giỏi đạt Vàng trở lên", () => {
    for (let tier = 0; tier < 3; tier++) {
      const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      const novice = median(seeds.map((s) => play(s * 13 + tier, tier, NOVICE).outcome().score));
      const great = median(seeds.map((s) => play(s * 13 + tier, tier, GREAT).outcome().score));
      expect(great).toBeGreaterThan(novice);
      expect(rankOf("fishing", tier, novice)).toBeLessThanOrEqual(2);
      expect(rankOf("fishing", tier, great)).toBeGreaterThanOrEqual(3);
      expect(great).toBeGreaterThan(MINI_DEFS.fishing.ranks[tier][1]);
    }
  });
});
