import { describe, expect, it, vi } from "vitest";

import { Rng } from "../core/rng";
import { MAT_IDS, type MatBag, type MatId } from "../meta/materials";
import type { Ctx } from "../render/draw";
import { create, MINING_CAPS, MiningGame, SWINGS, VEINS, type VeinKind } from "./mining";
import { runMini, testEnv } from "./testkit";
import { emptyMiniInput, type MiniInput, type MiniView } from "./types";

/* ------------------------------ bot kiểm thử ------------------------------ */

interface Skill {
  name: string;
  /** Độ lệch chuẩn của sai số bấm (giây). */
  sigma: number;
  /** Thời gian phản xạ sau khi điểm yếu đổi chỗ (giây). */
  react: number;
  /** Tỉ lệ bấm bừa. */
  blunder: number;
  /** Độ hiếm cao nhất dám chọn; -1 = chọn bừa. */
  maxRarity: number;
  pickDelay: number;
}

export const SKILLS: Skill[] = [
  { name: "Mới chơi", sigma: 0.11, react: 0.5, blunder: 0.14, maxRarity: -1, pickDelay: 2 },
  { name: "Bình thường", sigma: 0.07, react: 0.38, blunder: 0.06, maxRarity: 0, pickDelay: 1.4 },
  { name: "Khá", sigma: 0.045, react: 0.3, blunder: 0.025, maxRarity: 1, pickDelay: 1 },
  { name: "Giỏi", sigma: 0.028, react: 0.25, blunder: 0.008, maxRarity: 2, pickDelay: 0.8 },
  { name: "Hoàn hảo", sigma: 0.008, react: 0.2, blunder: 0, maxRarity: 2, pickDelay: 0.5 },
];

/** Bot có độ trễ phản xạ và sai số bấm kiểu người: đón kim đi qua tâm vùng vàng. */
function bot(skill: Skill, seed: number) {
  const r = new Rng(seed * 7919 + 13);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r.next()))) * Math.cos(2 * Math.PI * r.next());
  let pressAt = -1;
  let pickAt = -1;
  return (g: MiningGame, inp: MiniInput, t: number, dt: number) => {
    if (g.phase === "pick") {
      pressAt = -1;
      if (pickAt < 0) pickAt = t + skill.pickDelay * (0.7 + r.next() * 0.6);
      if (t >= pickAt) {
        pickAt = -1;
        let best = Math.floor(r.next() * 3);
        if (skill.maxRarity >= 0) {
          let br = -1;
          g.cards.forEach((c: VeinKind, i: number) => {
            const rar = VEINS[c].rarity;
            if (rar <= skill.maxRarity && rar > br) {
              br = rar;
              best = i;
            }
          });
        }
        inp.num = best + 1;
      }
      return;
    }
    pickAt = -1;
    if (!g.canStrike) return;
    if (pressAt < 0) {
      if (g.zoneAge < skill.react) return;
      if (r.chance(skill.blunder)) pressAt = t + r.range(0, 0.4);
      else {
        const eta = g.timeToZone();
        if (eta < 0.12) return; // quá sát: chờ lượt kim kế tiếp
        pressAt = t + Math.max(0, eta + gauss() * skill.sigma);
      }
    }
    if (t + dt / 2 >= pressAt) {
      inp.actionP = true;
      pressAt = -1;
    }
  };
}

function play(seed: number, tier: number, skill: Skill) {
  const g = new MiningGame(testEnv(seed, tier));
  const secs = runMini(g, bot(skill, seed), 400);
  return { g, out: g.outcome(), secs };
}

/** Ngưỡng hạng đề xuất [Đồng, Bạc, Vàng, Kim Cương] cho ba độ khó (cân bằng bằng bot bên dưới). */
export const RANKS = [
  [700, 2000, 3300, 4400],
  [800, 2000, 3600, 5800],
  [900, 1900, 3600, 6200],
];
const rankOf = (tier: number, score: number) => RANKS[tier].filter((th) => score >= th).length;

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

describe("Mỏ Tinh Thạch", () => {
  it("cùng seed + cùng input cho cùng kết quả", () => {
    const a = play(42, 1, SKILLS[2]);
    const b = play(42, 1, SKILLS[2]);
    expect(a.out).toEqual(b.out);
    expect(a.secs).toBe(b.secs);
    const c = play(43, 1, SKILLS[2]);
    expect(JSON.stringify(c.out)).not.toBe(JSON.stringify(a.out));
  });

  it("không bấm gì vẫn tự kết thúc", () => {
    const g = create(testEnv(5, 0));
    const secs = runMini(g, () => {}, 120);
    expect(g.done).toBe(true);
    expect(secs).toBeLessThan(40);
    const out = g.outcome();
    expect(out.success).toBe(false);
    expect(out.score).toBe(0);
    // chọn mạch rồi bỏ đó cũng không treo
    const g2 = new MiningGame(testEnv(5, 0));
    const secs2 = runMini(g2, (_g, inp, t) => {
      if (t < 0.5) inp.num = 1;
    }, 120);
    expect(g2.done).toBe(true);
    expect(secs2).toBeLessThan(45);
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

  it("bổ trượt mất chuỗi và mòn thêm một nhát; bổ trúng chỉ tốn một nhát", () => {
    const g = new MiningGame(testEnv(3, 0));
    g.choose(0);
    const step = (press: boolean) => {
      const inp = emptyMiniInput();
      inp.actionP = press;
      g.update(1 / 60, inp);
    };
    for (let i = 0; i < 20; i++) step(false);
    // đợi kim vào đúng tâm rồi bổ
    for (let i = 0; i < 600 && !(g.canStrike && Math.abs(g.needle - g.zoneC) < 0.01); i++) step(false);
    step(true);
    expect(g.swings).toBe(SWINGS - 1);
    expect(g.streak).toBe(1);
    // đợi kim ra xa vùng vàng rồi bổ
    for (let i = 0; i < 600 && !(g.canStrike && Math.abs(g.needle - g.zoneC) > g.zoneW + 0.05); i++) step(false);
    step(true);
    expect(g.swings).toBe(SWINGS - 3);
    expect(g.streak).toBe(0);
    expect(g.misses).toBe(1);
  });

  it("finishEarly kết thúc ngay và giữ thành quả", () => {
    const g = new MiningGame(testEnv(9, 0));
    runMini(g, bot(SKILLS[3], 9), 25);
    expect(g.done).toBe(false);
    const before = { ...g.loot };
    const score = g.score;
    expect(Object.keys(before).length).toBeGreaterThan(0);
    g.finishEarly();
    expect(g.done).toBe(true);
    const out = g.outcome();
    expect(out.loot).toEqual(before);
    expect(out.score).toBe(Math.round(score));
  });

  it("loot hợp lệ và không vượt trần trên nhiều seed, kể cả bot hoàn hảo", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (const skill of [SKILLS[1], SKILLS[3], SKILLS[4]]) {
        for (let seed = 1; seed <= 40; seed++) {
          const { g, out } = play(seed * 3 + tier, tier, skill);
          expect(g.done).toBe(true);
          const loot = out.loot ?? {};
          for (const k of Object.keys(loot) as MatId[]) {
            expect(MAT_IDS).toContain(k);
            expect(Number.isInteger(loot[k])).toBe(true);
            expect(loot[k]).toBeGreaterThan(0);
            expect(loot[k]).toBeLessThanOrEqual(MINING_CAPS[k]);
          }
          expect(n(loot, "silver_ore")).toBeLessThanOrEqual(6);
          expect(n(loot, "gold_ore")).toBeLessThanOrEqual(4);
          expect(n(loot, "magic_crystal")).toBeLessThanOrEqual(3);
          expect(n(loot, "diamond_shard")).toBeLessThanOrEqual(2);
          const ore = n(loot, "copper_ore") + n(loot, "iron_ore") + n(loot, "silver_ore") + n(loot, "gold_ore");
          expect(out.events).toEqual([{ type: "ore", n: ore }]);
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
    expect(runs.length).toBeGreaterThan(40);
    if (process.env.MINI_BALANCE) {
      const hist = (vals: number[]) => {
        const h: Record<number, number> = {};
        for (const v of vals) h[v] = (h[v] ?? 0) + 1;
        return JSON.stringify(h);
      };
      console.log(
        `[mining] lượt hạng Bạc/Dễ: ${runs.length}\n đá ${hist(runs.map((l) => n(l, "stone")))}\n than ${hist(runs.map((l) => n(l, "coal")))}` +
          `\n đồng+sắt ${hist(runs.map((l) => n(l, "copper_ore") + n(l, "iron_ore")))}\n bạc ${hist(runs.map((l) => n(l, "silver_ore")))}` +
          `\n vàng ${hist(runs.map((l) => n(l, "gold_ore")))} tinh thể ${hist(runs.map((l) => n(l, "magic_crystal")))} kc ${hist(runs.map((l) => n(l, "diamond_shard")))}`,
      );
    }
    const check = (vals: number[], lo: number, hi: number) => {
      expect(median(vals)).toBeGreaterThanOrEqual(lo);
      expect(median(vals)).toBeLessThanOrEqual(hi);
      // phần lớn các lượt nằm gọn trong khoảng, phần còn lại lệch không quá 2
      expect(vals.filter((v) => v >= lo && v <= hi).length / vals.length).toBeGreaterThanOrEqual(0.8);
      for (const v of vals) {
        expect(v).toBeGreaterThanOrEqual(lo - 2);
        expect(v).toBeLessThanOrEqual(hi + 2);
      }
    };
    check(runs.map((l) => n(l, "stone")), 4, 8);
    check(runs.map((l) => n(l, "coal")), 4, 8);
    // mạch bạc/vàng thay chỗ mạch thường nên quy đổi về quặng thường khi so khoảng 8–16
    check(runs.map((l) => n(l, "copper_ore") + n(l, "iron_ore") + n(l, "silver_ore") * 1.5 + n(l, "gold_ore") * 2.5), 8, 16);
    const share = (ok: (l: MatBag) => boolean) => runs.filter(ok).length / runs.length;
    expect(share((l) => n(l, "silver_ore") <= 3)).toBeGreaterThanOrEqual(0.9);
    expect(share((l) => n(l, "gold_ore") <= 2)).toBeGreaterThanOrEqual(0.9);
    expect(share((l) => n(l, "magic_crystal") <= 1)).toBeGreaterThanOrEqual(0.9);
    expect(runs.filter((l) => n(l, "diamond_shard") > 0).length / runs.length).toBeLessThanOrEqual(0.15);
    // kim cương hiếm với mọi tay nghề ở độ khó Dễ
    for (const skill of [SKILLS[1], SKILLS[3], SKILLS[4]]) {
      let withDiamond = 0;
      for (let seed = 1; seed <= 80; seed++) if (n(play(seed, 0, skill).out.loot, "diamond_shard") > 0) withDiamond += 1;
      expect(withDiamond / 80).toBeLessThanOrEqual(0.15);
    }
    // độ khó Khó: nhiều hơn nhưng không quá ×1.5 so với Dễ ở cùng tay nghề
    const total = (tier: number) => {
      let s = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const l = play(seed, tier, SKILLS[4]).out.loot ?? {};
        s += n(l, "stone") + n(l, "coal") + n(l, "copper_ore") + n(l, "iron_ore") + n(l, "silver_ore") + n(l, "gold_ore");
      }
      return s / 40;
    };
    expect(total(2)).toBeLessThanOrEqual(total(0) * 1.5);
  });

  it("render không ném lỗi ở mọi pha với ctx giả", () => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
    const g = new MiningGame(testEnv(11, 2));
    const ctx = fakeCtx();
    const drive = bot(SKILLS[3], 11);
    const inp = emptyMiniInput();
    const seen = new Set<string>();
    let t = 0;
    for (let i = 0; i < 60 * 300 && !g.done; i++) {
      inp.actionP = false;
      inp.num = 0;
      drive(g, inp, t, 1 / 60);
      g.update(1 / 60, inp);
      t += 1 / 60;
      seen.add(g.phase);
      if (i % 7 === 0) for (const v of VIEWS) expect(() => g.render(ctx, v, t)).not.toThrow();
    }
    expect(g.done).toBe(true);
    expect([...seen].sort()).toEqual(["break", "end", "mine", "pick"]);
    expect(() => g.render(ctx, VIEWS[0], t)).not.toThrow();
    vi.unstubAllGlobals();
  });

  it("bảng cân bằng điểm theo tay nghề (in ra khi MINI_BALANCE=1)", () => {
    const rows: string[] = [];
    const allMeds: number[][] = [];
    for (let tier = 0; tier < 3; tier++) {
      const meds: number[] = [];
      for (const skill of SKILLS) {
        const scores: number[] = [];
        const veins: number[] = [];
        const loots: MatBag[] = [];
        let ok = 0;
        let secs = 0;
        for (let seed = 1; seed <= 20; seed++) {
          const r = play(seed, tier, skill);
          scores.push(r.out.score);
          veins.push(r.g.veinsBroken);
          loots.push(r.out.loot ?? {});
          secs += r.secs;
          if (r.out.success) ok += 1;
        }
        meds.push(median(scores));
        const avg = (id: MatId) => (loots.reduce((s, l) => s + n(l, id), 0) / loots.length).toFixed(1);
        rows.push(
          `tier ${tier} | ${skill.name.padEnd(12)} | min ${Math.min(...scores)} | med ${median(scores)} | max ${Math.max(...scores)} | mạch ${median(veins)} | success ${ok}/20 | ${(secs / 20).toFixed(0)}s` +
            ` | đá ${avg("stone")} than ${avg("coal")} đồng ${avg("copper_ore")} sắt ${avg("iron_ore")} bạc ${avg("silver_ore")} vàng ${avg("gold_ore")} tinh thể ${avg("magic_crystal")} kc ${avg("diamond_shard")}`,
        );
      }
      allMeds.push(meds);
    }
    if (process.env.MINI_BALANCE) console.log(`\n[mining]\n${rows.join("\n")}`);
    allMeds.forEach((meds, tier) => {
      // tay nghề cao hơn thì điểm trung vị cao hơn, và rơi đúng hạng theo ngưỡng đề xuất
      for (let i = 1; i < meds.length; i++) expect(meds[i]).toBeGreaterThan(meds[i - 1]);
      expect(meds.map((m) => rankOf(tier, m))).toEqual([1, 2, 3, 4, 4]);
    });
  });
});
