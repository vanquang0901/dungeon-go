import { describe, expect, it, vi } from "vitest";

import { Rng } from "../core/rng";
import { MAT_IDS, type MatBag, type MatId } from "../meta/materials";
import type { Ctx } from "../render/draw";
import { runMini, testEnv } from "./testkit";
import { emptyMiniInput, type MiniInput, type MiniView } from "./types";
import { create, DURATION, type Hazard, WOOD_CAPS, WoodcutGame } from "./woodcut";

/* ------------------------------ bot kiểm thử ------------------------------ */

interface Skill {
  name: string;
  /** Độ lệch chuẩn của sai số bấm theo nhịp (giây). */
  sigma: number;
  /** Tỉ lệ bỏ lỡ một nhịp (ngập ngừng). */
  skip: number;
  /** Tỉ lệ không để ý một lần cành rơi. */
  dodgeFail: number;
  /** Thời gian phản xạ với tín hiệu báo trước (giây). */
  react: number;
}

export const SKILLS: Skill[] = [
  { name: "Mới chơi", sigma: 0.105, skip: 0.22, dodgeFail: 0.3, react: 0.45 },
  { name: "Bình thường", sigma: 0.068, skip: 0.1, dodgeFail: 0.12, react: 0.35 },
  { name: "Khá", sigma: 0.045, skip: 0.04, dodgeFail: 0.05, react: 0.28 },
  { name: "Giỏi", sigma: 0.028, skip: 0.01, dodgeFail: 0.015, react: 0.22 },
  { name: "Hoàn hảo", sigma: 0.008, skip: 0, dodgeFail: 0, react: 0.18 },
];

/** Ngưỡng hạng đề xuất [Đồng, Bạc, Vàng, Kim Cương] cho ba độ khó (cân bằng bằng bot bên dưới). */
export const RANKS = [
  [1000, 4200, 6800, 9400],
  [1000, 4400, 8400, 11800],
  [1000, 4600, 9800, 14600],
];
const rankOf = (tier: number, score: number) => RANKS[tier].filter((th) => score >= th).length;

/** Bot chặt theo nhịp với sai số kiểu người, đổi bên khi thấy cành sắp rơi xuống chỗ mình. */
function bot(skill: Skill, seed: number) {
  const r = new Rng(seed * 6007 + 5);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r.next()))) * Math.cos(2 * Math.PI * r.next());
  const ignored = new Map<Hazard, boolean>();
  let planned = -1;
  let pressAt = -1;
  let wasFall = false;
  return (g: WoodcutGame, inp: MiniInput, t: number, dt: number) => {
    if (g.phase === "end") return;
    const fall = g.phase === "fall";
    if (fall && !wasFall) {
      planned = -1;
      pressAt = -1;
    }
    wasFall = fall;
    // cành nguy hiểm nhất mà bot đã kịp nhận ra
    let hz: Hazard | null = null;
    for (const h of g.hazards) {
      if (h.landed || h.age < skill.react) continue;
      if (!ignored.has(h)) ignored.set(h, r.chance(skill.dodgeFail));
      if (ignored.get(h)) continue;
      if (!hz || h.t < hz.t) hz = h;
    }
    const danger = !!hz && hz.side === g.side;
    const press = (side: number) => {
      if (side < 0) inp.leftP = true;
      else inp.rightKeyP = true;
    };
    // nhát đã lên lịch tới giờ thì bấm trước, rồi mới lên lịch cho nhịp kế
    if (pressAt >= 0 && t + dt / 2 >= pressAt) {
      pressAt = -1;
      press(danger ? -g.side : g.side);
      return;
    }
    if (planned !== g.nextBeat && pressAt < 0) {
      planned = g.nextBeat;
      pressAt = r.chance(skill.skip) ? -1 : t + g.beatT + gauss() * skill.sigma;
    }
    // không còn nhịp nào trước khi cành rơi: né gấp
    if (danger && hz && hz.t < 0.2 && !(pressAt >= 0 && pressAt < t + hz.t - 0.05)) press(-g.side);
  };
}

function play(seed: number, tier: number, skill: Skill) {
  const g = new WoodcutGame(testEnv(seed, tier));
  const secs = runMini(g, bot(skill, seed), 200);
  return { g, out: g.outcome(), secs };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const n = (bag: MatBag | undefined, id: MatId) => bag?.[id] ?? 0;

function fakeCtx(): Ctx {
  const grad = { addColorStop() {} };
  const store: Record<string | symbol, unknown> = { globalAlpha: 1 };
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

const VIEWS: MiniView[] = [
  { left: 0, top: 0, right: 1280, bottom: 720, scale: 1 },
  { left: -260, top: 0, right: 1540, bottom: 720, scale: 0.8 },
  { left: 0, top: -180, right: 1280, bottom: 900, scale: 0.6 },
];

/* --------------------------------- kiểm thử -------------------------------- */

describe("Đốn Gỗ Rừng Sồi", () => {
  it("cùng seed + cùng input cho cùng kết quả", () => {
    const a = play(21, 1, SKILLS[2]);
    const b = play(21, 1, SKILLS[2]);
    expect(a.out).toEqual(b.out);
    expect(a.secs).toBe(b.secs);
    const c = play(22, 1, SKILLS[2]);
    expect(JSON.stringify(c.out)).not.toBe(JSON.stringify(a.out));
  });

  it("không bấm gì vẫn tự kết thúc", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = create(testEnv(4, tier));
      const secs = runMini(g, () => {}, 200);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(30);
      const out = g.outcome();
      expect(out.success).toBe(false);
      expect(out.score).toBeLessThan(100);
    }
  });

  it("không bao giờ kéo dài quá giới hạn thời gian", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { secs, g } = play(seed, seed % 3, SKILLS[4]);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(DURATION + 3);
    }
  });

  it("bot giỏi đạt success và điểm cao hơn rõ rệt bot kém", () => {
    for (let tier = 0; tier < 3; tier++) {
      const good: number[] = [];
      const bad: number[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        const a = play(seed, tier, SKILLS[3]);
        expect(a.out.success).toBe(true);
        good.push(a.out.score);
        bad.push(play(seed, tier, SKILLS[0]).out.score);
      }
      expect(median(good)).toBeGreaterThan(median(bad) * 2);
    }
  });

  it("mỗi nhịp chỉ chặt một nhát; đổi bên vẫn luôn được", () => {
    const g = new WoodcutGame(testEnv(2, 0));
    const step = (key?: "L" | "R") => {
      const inp = emptyMiniInput();
      if (key === "L") inp.leftP = true;
      if (key === "R") inp.rightKeyP = true;
      g.update(1 / 60, inp);
    };
    // đợi đúng nhịp đầu rồi chặt: Hoàn Hảo
    for (let i = 0; i < 300 && g.beatT > 1 / 60; i++) step();
    step("L");
    expect(g.chops).toBe(1);
    expect(g.perfects).toBe(1);
    // bấm tiếp ngay: không chặt thêm, nhưng đổi bên thì vẫn sang
    step("L");
    step("R");
    expect(g.chops).toBe(1);
    expect(g.side).toBe(1);
    // bấm lệch xa nhịp kế: vẫn chặt nhưng không tăng chuỗi
    for (let i = 0; i < 300 && g.beatT > g.period * 0.4; i++) step();
    step("R");
    expect(g.chops).toBe(2);
    expect(g.weaks).toBe(1);
    expect(g.chain).toBe(1);
  });

  it("cành rơi luôn báo trước và đứng đúng bên đó thì mất tim", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new WoodcutGame(testEnv(7, tier));
      const inp = emptyMiniInput();
      let minWarn = 9;
      let hearts = g.hearts;
      for (let i = 0; i < 60 * 40 && !g.done; i++) {
        const before = g.hearts;
        g.update(1 / 60, inp);
        for (const h of g.hazards) if (!h.landed) minWarn = Math.min(minWarn, h.warn);
        if (g.hearts < before) hearts = g.hearts;
      }
      expect(minWarn).toBeGreaterThanOrEqual(0.7);
      expect(minWarn).toBeLessThanOrEqual(1.1);
      expect(hearts).toBeLessThan(3);
    }
  });

  it("finishEarly kết thúc ngay và giữ thành quả", () => {
    const g = new WoodcutGame(testEnv(9, 0));
    runMini(g, bot(SKILLS[3], 9), 30);
    expect(g.done).toBe(false);
    const before = { ...g.loot };
    const score = g.score;
    expect(n(before, "wood")).toBeGreaterThan(0);
    g.finishEarly();
    expect(g.done).toBe(true);
    const out = g.outcome();
    expect(out.loot).toEqual(before);
    expect(out.score).toBe(Math.round(score));
  });

  it("loot hợp lệ và không vượt trần trên nhiều seed, kể cả bot hoàn hảo", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (const skill of [SKILLS[1], SKILLS[3], SKILLS[4]]) {
        for (let seed = 1; seed <= 30; seed++) {
          const { g, out } = play(seed * 3 + tier, tier, skill);
          expect(g.done).toBe(true);
          const loot = out.loot ?? {};
          for (const k of Object.keys(loot) as MatId[]) {
            expect(MAT_IDS).toContain(k);
            expect(Number.isInteger(loot[k])).toBe(true);
            expect(loot[k]).toBeGreaterThan(0);
            expect(loot[k]).toBeLessThanOrEqual(WOOD_CAPS[k]);
          }
          expect(n(loot, "wood")).toBeLessThanOrEqual(60);
          expect(n(loot, "ancient_wood")).toBeLessThanOrEqual(4);
          expect(n(loot, "magic_bark")).toBeLessThanOrEqual(4);
          expect(n(loot, "nature_essence")).toBeLessThanOrEqual(2);
          expect(n(loot, "herb")).toBeLessThanOrEqual(5);
          expect(out.events).toEqual([{ type: "wood", n: n(loot, "wood") + n(loot, "ancient_wood") }]);
          expect(out.stats.length).toBeGreaterThanOrEqual(3);
          expect(out.stats.length).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it("kinh tế một lượt hạng Bạc ở độ khó Dễ nằm trong khoảng được giao", () => {
    // gom mọi lượt (đủ tay nghề) có điểm rơi vào hạng Bạc theo ngưỡng đề xuất
    const runs: MatBag[] = [];
    for (const skill of SKILLS.slice(0, 4)) {
      for (let seed = 1; seed <= 60; seed++) {
        const out = play(seed, 0, skill).out;
        if (rankOf(0, out.score) === 2) runs.push(out.loot ?? {});
      }
    }
    if (process.env.MINI_BALANCE) {
      const hist = (vals: number[]) => {
        const h: Record<number, number> = {};
        for (const v of vals) h[v] = (h[v] ?? 0) + 1;
        return JSON.stringify(h);
      };
      console.log(
        `[woodcut] lượt hạng Bạc/Dễ: ${runs.length}\n gỗ ${hist(runs.map((l) => n(l, "wood")))}\n thảo dược ${hist(runs.map((l) => n(l, "herb")))}` +
          `\n vỏ phép ${hist(runs.map((l) => n(l, "magic_bark")))} cổ thụ ${hist(runs.map((l) => n(l, "ancient_wood")))} tinh chất ${hist(runs.map((l) => n(l, "nature_essence")))}`,
      );
    }
    expect(runs.length).toBeGreaterThan(40);
    const wood = runs.map((l) => n(l, "wood"));
    expect(median(wood)).toBeGreaterThanOrEqual(12);
    expect(median(wood)).toBeLessThanOrEqual(25);
    expect(wood.filter((v) => v >= 12 && v <= 25).length / wood.length).toBeGreaterThanOrEqual(0.8);
    for (const v of wood) {
      expect(v).toBeGreaterThanOrEqual(9);
      expect(v).toBeLessThanOrEqual(29);
    }
    const share = (ok: (l: MatBag) => boolean) => runs.filter(ok).length / runs.length;
    expect(share((l) => n(l, "herb") <= 3)).toBeGreaterThanOrEqual(0.9);
    expect(share((l) => n(l, "magic_bark") <= 2)).toBeGreaterThanOrEqual(0.9);
    expect(share((l) => n(l, "ancient_wood") <= 2)).toBeGreaterThanOrEqual(0.9);
    for (const l of runs) expect(n(l, "nature_essence")).toBeLessThanOrEqual(1);
    expect(share((l) => n(l, "nature_essence") > 0)).toBeLessThanOrEqual(0.2);
  });

  it("render không ném lỗi ở mọi pha với ctx giả", () => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
    for (const [seed, skill] of [[11, SKILLS[4]], [12, SKILLS[0]]] as [number, Skill][]) {
      const g = new WoodcutGame(testEnv(seed, 2));
      const ctx = fakeCtx();
      const drive = bot(skill, seed);
      const inp = emptyMiniInput();
      const seen = new Set<string>();
      let t = 0;
      for (let i = 0; i < 60 * 120 && !g.done; i++) {
        inp.leftP = false;
        inp.rightKeyP = false;
        drive(g, inp, t, 1 / 60);
        g.update(1 / 60, inp);
        t += 1 / 60;
        seen.add(g.phase);
        if (i % 5 === 0) for (const v of VIEWS) expect(() => g.render(ctx, v, t)).not.toThrow();
      }
      expect(g.done).toBe(true);
      expect([...seen].sort()).toEqual(["chop", "end", "fall"]);
      expect(() => g.render(ctx, VIEWS[0], t)).not.toThrow();
    }
    vi.unstubAllGlobals();
  });

  it("bảng cân bằng điểm theo tay nghề (in ra khi MINI_BALANCE=1)", () => {
    const rows: string[] = [];
    const allMeds: number[][] = [];
    for (let tier = 0; tier < 3; tier++) {
      const meds: number[] = [];
      for (const skill of SKILLS) {
        const scores: number[] = [];
        const trees: number[] = [];
        const loots: MatBag[] = [];
        let ok = 0;
        let secs = 0;
        let hits = 0;
        let chops = 0;
        let perfects = 0;
        let weaks = 0;
        for (let seed = 1; seed <= 20; seed++) {
          const r = play(seed, tier, skill);
          scores.push(r.out.score);
          trees.push(r.g.trees);
          loots.push(r.out.loot ?? {});
          secs += r.secs;
          hits += r.g.hitsTaken;
          chops += r.g.chops;
          perfects += r.g.perfects;
          weaks += r.g.weaks;
          if (r.out.success) ok += 1;
        }
        meds.push(median(scores));
        const avg = (id: MatId) => (loots.reduce((s, l) => s + n(l, id), 0) / loots.length).toFixed(1);
        rows.push(
          `tier ${tier} | ${skill.name.padEnd(12)} | min ${Math.min(...scores)} | med ${median(scores)} | max ${Math.max(...scores)} | cây ${median(trees)} | success ${ok}/20 | ${(secs / 20).toFixed(0)}s | trúng ${(hits / 20).toFixed(1)} | nhát ${(chops / 20).toFixed(0)} (HH ${(perfects / 20).toFixed(0)}, lệch ${(weaks / 20).toFixed(0)})` +
            ` | gỗ ${avg("wood")} thảo ${avg("herb")} vỏ ${avg("magic_bark")} cổ thụ ${avg("ancient_wood")} tinh chất ${avg("nature_essence")}`,
        );
      }
      allMeds.push(meds);
    }
    if (process.env.MINI_BALANCE) console.log(`\n[woodcut]\n${rows.join("\n")}`);
    allMeds.forEach((meds, tier) => {
      // tay nghề cao hơn thì điểm trung vị cao hơn, và rơi đúng hạng theo ngưỡng đề xuất
      for (let i = 1; i < meds.length; i++) expect(meds[i]).toBeGreaterThan(meds[i - 1]);
      expect(meds.map((m) => rankOf(tier, m))).toEqual([1, 2, 3, 4, 4]);
    });
  });
});
