import { describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { FORGE_BY_ID, FORGE_RECIPES, forgeQuality } from "../meta/crafting";
import type { Ctx } from "../render/draw";
import { create, FORGE_Q_LEAD, FORGE_Q_RUN, FORGE_ZONE, ForgeGame } from "./forge";
import { runMini, testEnv } from "./testkit";
import type { MiniInput, MiniView } from "./types";

/* ------------------------------ ctx giả để vẽ ------------------------------ */

function stubCtx(): Ctx {
  const grad = { addColorStop() {} };
  const store: Record<string | symbol, unknown> = {};
  return new Proxy(store, {
    get(t, prop) {
      if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => grad;
      if (prop === "measureText") return () => ({ width: 10 });
      if (prop in t) return t[prop];
      return () => {};
    },
    set(t, prop, v) {
      t[prop] = v;
      return true;
    },
  }) as unknown as Ctx;
}

// drawGlow dựng sprite qua document.createElement: cho nó một canvas giả
vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx() }) });

const VIEWS: MiniView[] = [
  { left: 0, top: 0, right: 1280, bottom: 720, scale: 1 },
  { left: -180, top: 0, right: 1460, bottom: 720, scale: 0.8 },
  { left: 0, top: -140, right: 1280, bottom: 860, scale: 0.6 },
];

/* ---------------------------------- bot ----------------------------------- */

interface Skill {
  name: string;
  /** Nung: độ trễ nhận biết nhiệt (giây) và mức nhìn trước theo đà tăng. */
  heatDelay: number;
  heatLook: number;
  /** Quai búa: độ lệch chuẩn + độ lệch cố định của thời điểm gõ, tỉ lệ bỏ nốt và gõ thừa. */
  sigma: number;
  bias: number;
  skip: number;
  stray: number;
  /** Tôi: độ lệch chuẩn + độ lệch cố định (giây). */
  qSigma: number;
  qBias: number;
}

const SKILLS: Skill[] = [
  { name: "mới chơi", heatDelay: 0.42, heatLook: 0, sigma: 0.105, bias: 0.03, skip: 0.08, stray: 0.06, qSigma: 0.16, qBias: 0.05 },
  { name: "bình thường", heatDelay: 0.28, heatLook: 0, sigma: 0.07, bias: 0.015, skip: 0.03, stray: 0.02, qSigma: 0.1, qBias: 0.02 },
  { name: "khá", heatDelay: 0.18, heatLook: 0.1, sigma: 0.045, bias: 0.005, skip: 0.01, stray: 0, qSigma: 0.06, qBias: 0 },
  { name: "giỏi", heatDelay: 0.1, heatLook: 0.15, sigma: 0.024, bias: 0, skip: 0, stray: 0, qSigma: 0.035, qBias: 0 },
  { name: "hoàn hảo", heatDelay: 0, heatLook: 0.15, sigma: 0.008, bias: 0, skip: 0, stray: 0, qSigma: 0.01, qBias: 0 },
];

const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r.next()))) * Math.cos(2 * Math.PI * r.next());

/** Bot chơi qua MiniInput: giữ Space theo nhiệt kế, gõ theo bản nhịp có sai số, bấm tôi một lần. */
function forgeBot(s: Skill, seed: number) {
  const rng = new Rng(seed);
  const hist: { t: number; v: number }[] = [];
  let plan: number[] | null = null;
  let k = 0;
  let qPlan = -1;
  return (g: ForgeGame, inp: MiniInput) => {
    if (g.stage === "heat") {
      hist.push({ t: g.heatT, v: g.temp + g.vel * s.heatLook });
      while (hist.length > 1 && hist[1].t <= g.heatT - s.heatDelay) hist.shift();
      inp.action = hist[0].v < (FORGE_ZONE[0] + FORGE_ZONE[1]) / 2;
      return;
    }
    inp.action = false;
    if (g.stage === "hammer") {
      if (!plan) {
        plan = [];
        let prev = -9;
        for (const n of g.notes) {
          const tight = n.t - prev < 0.3 ? 1.3 : 1;
          prev = n.t;
          if (rng.chance(s.stray)) plan.push(n.t - g.beat * rng.range(0.35, 0.65));
          if (rng.chance(s.skip)) continue;
          plan.push(n.t + s.bias + gauss(rng) * s.sigma * tight);
        }
        plan.sort((a, b) => a - b);
      }
      if (k < plan.length && g.hT >= plan[k]) {
        k += 1;
        inp.actionP = true;
      }
      return;
    }
    if (g.stage === "quench" && g.quench === null) {
      if (qPlan < 0) qPlan = g.green + (s.qBias + gauss(rng) * s.qSigma) / FORGE_Q_RUN;
      if (g.qT >= FORGE_Q_LEAD && g.needle >= qPlan) inp.actionP = true;
    }
  };
}

function play(seed: number, recipe: string, skill: Skill) {
  const g = new ForgeGame(testEnv(seed, 0, { recipe }));
  const secs = runMini(g, forgeBot(skill, seed * 7919 + 5), 300);
  return { g, secs, out: g.outcome() };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/** Năm công thức đại diện: ba mức bpm của FORGE_TIERS + hai công thức đặc biệt. */
const SAMPLE = ["rare_sword", "epic_armor", "legendary_bow", "stone", "dust"];

/* --------------------------------- kiểm thử -------------------------------- */

describe("Rèn Theo Nhịp", () => {
  it("đọc công thức từ options; thiếu / sai id thì dùng công thức đầu tiên", () => {
    for (const id of SAMPLE) {
      const g = new ForgeGame(testEnv(1, 0, { recipe: id }));
      expect(g.recipe).toBe(FORGE_BY_ID[id]);
      expect(g.notes.length).toBe(FORGE_BY_ID[id].notes);
      expect(g.beat).toBeCloseTo(60 / FORGE_BY_ID[id].bpm, 6);
      // nốt tăng dần, đúng lưới móc đơn
      for (let i = 1; i < g.notes.length; i++) expect(g.notes[i].t - g.notes[i - 1].t).toBeGreaterThan(g.beat * 0.49);
    }
    expect(new ForgeGame(testEnv(1, 0, {})).recipe).toBe(FORGE_RECIPES[0]);
    expect(new ForgeGame(testEnv(1, 0, { recipe: "khong_co" })).recipe).toBe(FORGE_RECIPES[0]);
    expect(new ForgeGame(testEnv(1, 0, { recipe: 42 })).recipe).toBe(FORGE_RECIPES[0]);
  });

  it("cùng seed + cùng input cho cùng kết quả", () => {
    for (const id of SAMPLE) {
      const a = play(21, id, SKILLS[1]);
      const b = play(21, id, SKILLS[1]);
      expect(JSON.stringify(a.out)).toBe(JSON.stringify(b.out));
      expect(a.secs).toBe(b.secs);
    }
  });

  it("không bấm gì vẫn tự kết thúc với độ chuẩn thấp", () => {
    for (const id of SAMPLE) {
      const g = new ForgeGame(testEnv(4, 0, { recipe: id }));
      const secs = runMini(g, () => {}, 300);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(70);
      const out = g.outcome();
      expect(out.score).toBeLessThan(40);
      expect(out.success).toBe(false);
      expect(g.counts.miss).toBe(g.notes.length);
      expect(g.quench).toBe(0);
    }
  });

  it("giữ Space suốt hoặc gõ loạn xạ đều cho độ chuẩn thấp", () => {
    // giữ bễ liên tục: phôi cháy xém, không gõ nốt nào
    const hold = new ForgeGame(testEnv(6, 0, { recipe: "rare_sword" }));
    runMini(hold, (_g, inp) => {
      inp.action = true;
    }, 300);
    expect(hold.heatAcc).toBeLessThan(0.2);
    expect(hold.outcome().score).toBeLessThan(40);
    // gõ liên hồi 10 lần / giây: nốt chỉ được Tốt / Tuyệt, còn bị trừ vì gõ thừa
    for (const id of SAMPLE) {
      const spam = new ForgeGame(testEnv(6, 0, { recipe: id }));
      let acc = 0;
      runMini(spam, (_g, inp, _t, dt) => {
        acc += dt;
        if (acc >= 0.1) {
          acc -= 0.1;
          inp.actionP = true;
        }
      }, 300);
      expect(spam.done).toBe(true);
      expect(spam.hammerAcc).toBeLessThan(0.5);
      expect(spam.outcome().score).toBeLessThan(40);
    }
  });

  it("bot hoàn hảo đạt Hoàn Mỹ (≥ 95) và hơn hẳn bot mới chơi", () => {
    for (const id of SAMPLE) {
      const best: number[] = [];
      const worst: number[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        const a = play(seed, id, SKILLS[4]);
        expect(a.out.score).toBeGreaterThanOrEqual(95);
        expect(a.out.success).toBe(true);
        expect(forgeQuality(a.out.score)).toBe(3);
        best.push(a.out.score);
        worst.push(play(seed, id, SKILLS[0]).out.score);
      }
      expect(median(best)).toBeGreaterThan(median(worst) + 25);
    }
  });

  it("finishEarly ở từng công đoạn: kết thúc ngay, giữ phần đã làm, phần còn lại là trượt", () => {
    const bot = () => forgeBot(SKILLS[4], 3);
    const until = (stop: (g: ForgeGame) => boolean) => {
      const g = new ForgeGame(testEnv(3, 0, { recipe: "epic_armor" }));
      const b = bot();
      runMini(g, (gg, inp) => {
        if (stop(gg)) gg.finishEarly();
        else b(gg, inp);
      }, 300);
      return g;
    };
    // giữa lúc nung: chỉ có một phần điểm nung
    const heat = until((g) => g.stage === "heat" && g.heatT >= 5.6);
    expect(heat.done).toBe(true);
    expect(heat.stage).toBe("end");
    const hOut = heat.outcome();
    expect(hOut.score).toBeGreaterThan(5);
    expect(hOut.score).toBeLessThan(20);
    expect(hOut.success).toBe(false);
    expect(heat.cursor).toBe(0);
    // giữa lúc quai búa: nung trọn + khoảng nửa số nốt
    const ham = until((g) => g.stage === "hammer" && g.cursor >= 14);
    expect(ham.done).toBe(true);
    const mOut = ham.outcome();
    expect(ham.heatAcc).toBeGreaterThan(0.9);
    expect(ham.counts.perfect + ham.counts.great + ham.counts.good).toBe(14);
    expect(mOut.score).toBeGreaterThan(40);
    expect(mOut.score).toBeLessThan(60);
    expect(mOut.success).toBe(true);
    // trước khi nhúng nước: mất trọn 20% của công đoạn tôi
    const que = until((g) => g.stage === "quench");
    const qOut = que.outcome();
    expect(que.quench).toBeNull();
    expect(qOut.score).toBeGreaterThanOrEqual(75);
    expect(qOut.score).toBeLessThanOrEqual(80);
    // gọi lại sau khi đã xong không đổi kết quả
    que.finishEarly();
    expect(que.outcome().score).toBe(qOut.score);
    // chưa làm gì cả
    const g0 = new ForgeGame(testEnv(3, 0, { recipe: "stone" }));
    g0.finishEarly();
    expect(g0.done).toBe(true);
    expect(g0.outcome().score).toBe(0);
  });

  it("kết quả: độ chuẩn nguyên 0..100, có chi tiết từng công đoạn, không tự cấp loot / vàng", () => {
    for (const s of SKILLS) {
      const { out, g } = play(17, "legendary_bow", s);
      expect(Number.isInteger(out.score)).toBe(true);
      expect(out.score).toBeGreaterThanOrEqual(0);
      expect(out.score).toBeLessThanOrEqual(100);
      expect(out.success).toBe(out.score >= 40);
      expect(out.loot).toBeUndefined();
      expect(out.gold).toBeUndefined();
      expect(out.events).toBeUndefined();
      expect(out.stats.map((x) => x.label)).toEqual(["Nung", "Quai búa", "Tôi", "Nốt Hoàn Hảo", "Chuỗi dài nhất"]);
      expect(out.detail?.quality).toBe(forgeQuality(out.score));
      expect(out.detail?.recipe).toBe("legendary_bow");
      const sum = g.counts.perfect + g.counts.great + g.counts.good + g.counts.miss;
      expect(sum).toBe(g.notes.length);
    }
  });

  it("render không ném lỗi ở mọi công đoạn, mọi hình dáng món đồ và nhiều khung nhìn", () => {
    const ctx = stubCtx();
    const stages = new Set<string>();
    for (const [i, r] of FORGE_RECIPES.entries()) {
      // mọi công thức ở trạng thái ban đầu + vài bước
      const g = create(testEnv(2, 0, { recipe: r.id })) as ForgeGame;
      expect(() => g.render(ctx, VIEWS[i % 3], 0)).not.toThrow();
      if (i % 3 !== 0 && r.kind === "gear" && r.tier?.id !== "rare") continue;
      const bot = forgeBot(SKILLS[i % 5], 31 + i);
      let frame = 0;
      runMini(g, (gg, inp, t) => {
        bot(gg, inp);
        stages.add(gg.stage);
        if (frame++ % 9 === 0) expect(() => gg.render(ctx, VIEWS[frame % 3], t)).not.toThrow();
      }, 300);
      expect(g.done).toBe(true);
      expect(() => g.render(ctx, VIEWS[1], 50)).not.toThrow();
    }
    expect([...stages].sort()).toEqual(["end", "hammer", "heat", "quench"]);
  });

  it("bảng phân bố độ chuẩn theo tay nghề × công thức", () => {
    const rows: string[] = [];
    const all: number[][] = SKILLS.map(() => []);
    for (const id of SAMPLE) {
      const r = FORGE_BY_ID[id];
      for (const [si, s] of SKILLS.entries()) {
        const scores: number[] = [];
        let heat = 0;
        let ham = 0;
        let que = 0;
        let secs = 0;
        const N = 16;
        for (let seed = 1; seed <= N; seed++) {
          const p = play(seed * 13 + si, id, s);
          scores.push(p.out.score);
          all[si].push(p.out.score);
          heat += p.g.heatAcc;
          ham += p.g.hammerAcc;
          que += p.g.quenchAcc;
          secs += p.secs;
        }
        rows.push(
          `${id.padEnd(14)} ${String(r.bpm).padStart(3)}bpm/${r.notes} | ${s.name.padEnd(12)} | min ${String(Math.min(...scores)).padStart(3)} | med ${String(median(scores)).padStart(3)} | max ${String(Math.max(...scores)).padStart(3)} | nung ${(heat / N * 100).toFixed(0)} búa ${(ham / N * 100).toFixed(0)} tôi ${(que / N * 100).toFixed(0)} | ${(secs / N).toFixed(0)}s`,
        );
      }
    }
    rows.push(`TỔNG | ${SKILLS.map((s, i) => `${s.name}: ${Math.min(...all[i])}/${median(all[i])}/${Math.max(...all[i])}`).join(" | ")}`);
    console.log(`\n[forge] bảng bot\n${rows.join("\n")}`);
    const m = all.map(median);
    // mới chơi ≈ Thường, bình thường ≈ Tốt, khá ≈ Tuyệt Hảo, giỏi / hoàn hảo ≈ Hoàn Mỹ
    expect(m[0]).toBeGreaterThanOrEqual(45);
    expect(m[0]).toBeLessThan(60);
    expect(m[1]).toBeGreaterThanOrEqual(60);
    expect(m[1]).toBeLessThan(80);
    expect(m[2]).toBeGreaterThanOrEqual(80);
    expect(m[2]).toBeLessThan(95);
    expect(m[3]).toBeGreaterThanOrEqual(95);
    expect(m[4]).toBeGreaterThanOrEqual(95);
  });
});
