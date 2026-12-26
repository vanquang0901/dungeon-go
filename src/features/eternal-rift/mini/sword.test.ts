import { describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import type { Ctx } from "../render/draw";
import { create, SWORD_DURATION, SwordGame } from "./sword";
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
  /** Phản xạ: không thể bấm sớm hơn chừng này sau khi đòn bắt đầu lộ. */
  react: number;
  /** Độ lệch chuẩn của thời điểm bấm (giây). */
  sigma: number;
  /** Bấm đỡ trước lúc trúng bao lâu (nhỏ = sát = dễ Hoàn Hảo). */
  lead: number;
  /** Đọc nhầm loại đòn. */
  misread: number;
  /** Tỉ lệ mắc đòn nhử. */
  feintFall: number;
  /** Nhịp chém khi hình nhân sơ hở, và độ trễ trước nhát đầu. */
  cadence: number;
  atkDelay: number;
  /** Số lần chém bừa mỗi giây khi hình nhân không sơ hở. */
  rash: number;
}

const SKILLS: Skill[] = [
  { name: "mới chơi", react: 0.45, sigma: 0.13, lead: 0.24, misread: 0.22, feintFall: 0.9, cadence: 0.55, atkDelay: 0.5, rash: 0.05 },
  { name: "bình thường", react: 0.34, sigma: 0.085, lead: 0.17, misread: 0.08, feintFall: 0.6, cadence: 0.42, atkDelay: 0.36, rash: 0.015 },
  { name: "khá", react: 0.27, sigma: 0.055, lead: 0.12, misread: 0.03, feintFall: 0.3, cadence: 0.36, atkDelay: 0.28, rash: 0.004 },
  { name: "giỏi", react: 0.22, sigma: 0.035, lead: 0.085, misread: 0.01, feintFall: 0.1, cadence: 0.33, atkDelay: 0.22, rash: 0 },
  { name: "hoàn hảo", react: 0.15, sigma: 0.01, lead: 0.05, misread: 0, feintFall: 0, cadence: 0.31, atkDelay: 0.1, rash: 0 },
];

const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r.next()))) * Math.cos(2 * Math.PI * r.next());

/** Bot đọc đúng những gì người chơi thấy (`incoming`, `canHit`) rồi bấm phím qua MiniInput. */
function swordBot(s: Skill, seed: number) {
  const rng = new Rng(seed);
  let planId = -1;
  let planAt = 0;
  let planAct: "guard" | "dash" = "guard";
  let pressed = false;
  let openSince = -1;
  let nextAtk = 0;
  return (g: SwordGame, inp: MiniInput, t: number, dt: number) => {
    const inc = g.incoming();
    if (inc) {
      if (inc.id !== planId) {
        planId = inc.id;
        pressed = false;
        const right = inc.kind === "slash" ? "guard" : "dash";
        planAct = rng.chance(s.misread) ? (right === "guard" ? "dash" : "guard") : right;
        const fooled = inc.feint && rng.chance(s.feintFall);
        const impact = fooled ? inc.wind : inc.total;
        const lead = planAct === "guard" ? s.lead : Math.min(s.lead + 0.03, g.cfg.iframe * 0.6);
        planAt = Math.max(s.react, impact - lead + gauss(rng) * s.sigma);
      }
      if (!pressed && inc.age >= planAt) {
        pressed = true;
        if (planAct === "guard") inp.pressed.push("KeyK");
        else inp.actionP = true;
      }
    }
    if (g.canHit) {
      if (openSince < 0) openSince = t;
      if (t - openSince >= s.atkDelay && t >= nextAtk) {
        inp.pressed.push("KeyJ");
        nextAtk = t + s.cadence;
      }
    } else {
      openSince = -1;
      if (s.rash > 0 && rng.chance(s.rash * dt)) inp.downP = true;
    }
  };
}

function play(seed: number, tier: number, skill: Skill) {
  const g = new SwordGame(testEnv(seed, tier));
  const secs = runMini(g, swordBot(skill, seed * 7919 + 13), 400);
  return { g, secs, out: g.outcome() };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/* --------------------------------- kiểm thử -------------------------------- */

describe("Luyện Kiếm", () => {
  it("cùng seed + cùng input cho cùng kết quả", () => {
    for (const tier of [0, 1, 2]) {
      const a = play(42, tier, SKILLS[2]);
      const b = play(42, tier, SKILLS[2]);
      expect(JSON.stringify(a.out)).toBe(JSON.stringify(b.out));
      expect(a.secs).toBe(b.secs);
    }
  });

  it("không bấm gì vẫn tự kết thúc: hết tim, không thành công", () => {
    for (const tier of [0, 1, 2]) {
      const g = new SwordGame(testEnv(5, tier));
      const secs = runMini(g, () => {}, 400);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(40);
      const out = g.outcome();
      expect(out.success).toBe(false);
      expect(g.hearts).toBe(0);
      expect(out.score).toBe(0);
    }
  });

  it("bấm loạn mọi phím cũng kết thúc trong thời gian hữu hạn", () => {
    const g = new SwordGame(testEnv(9, 1));
    const rng = new Rng(77);
    const secs = runMini(g, (_g, inp) => {
      if (rng.chance(0.2)) inp.pressed.push(rng.pick(["KeyJ", "KeyK"]));
      if (rng.chance(0.08)) inp.actionP = true;
      if (rng.chance(0.05)) inp.rightP = true;
    }, 400);
    expect(g.done).toBe(true);
    expect(secs).toBeLessThan(SWORD_DURATION + 30);
  });

  it("bot giỏi hoàn thành cả 3 bài và hơn hẳn bot mới chơi", () => {
    for (const tier of [0, 1, 2]) {
      const good: number[] = [];
      const bad: number[] = [];
      let wins = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const a = play(seed, tier, SKILLS[4]);
        const b = play(seed, tier, SKILLS[0]);
        good.push(a.out.score);
        bad.push(b.out.score);
        if (a.out.success) wins += 1;
        expect(a.g.lessonsDone).toBe(a.out.success ? 3 : a.g.lessonsDone);
      }
      expect(wins).toBe(10);
      expect(median(good)).toBeGreaterThan(median(bad) * 2.5);
    }
  });

  it("đỡ sát là Đỡ Hoàn Hảo làm choáng, đỡ sớm là đỡ thường, đâm thì phải lướt", () => {
    // Dễ + seed cố định: bài 1 chỉ có đòn chém đơn
    const run = (lead: number) => {
      const g = new SwordGame(testEnv(3, 0));
      let id = -1;
      runMini(g, (gg, inp) => {
        const inc = gg.incoming();
        if (inc && inc.id !== id && inc.total - inc.age <= lead) {
          id = inc.id;
          inp.pressed.push("KeyK");
        }
      }, 12);
      return g;
    };
    const tight = run(0.06);
    expect(tight.perfects).toBeGreaterThan(0);
    expect(tight.perfects).toBe(tight.blocks);
    const early = run(0.3);
    expect(early.blocks).toBeGreaterThan(0);
    expect(early.perfects).toBe(0);
    expect(early.hearts).toBe(3);
    // chỉ đỡ mà không lướt thì không qua nổi bài 2 (đâm không đỡ được)
    const g = new SwordGame(testEnv(3, 0));
    let id = -1;
    runMini(g, (gg, inp) => {
      const inc = gg.incoming();
      if (inc && inc.id !== id && inc.total - inc.age <= 0.2) {
        id = inc.id;
        inp.rightP = true;
      }
    }, 400);
    expect(g.lessonsDone).toBe(1);
    expect(g.hearts).toBe(0);
  });

  it("bấm bừa một phím không qua được: chỉ đỡ, chỉ lướt, chỉ chém đều thua sớm", () => {
    const rows: string[] = [];
    for (const tier of [0, 1, 2]) {
      for (const [name, key] of [["đỡ", "KeyK"], ["chém", "KeyJ"], ["lướt", "Space"], ["loạn", "*"]] as const) {
        const scores: number[] = [];
        for (let seed = 1; seed <= 12; seed++) {
          const g = new SwordGame(testEnv(seed, tier));
          const rng = new Rng(seed + 500);
          let acc = 0;
          runMini(g, (_g, inp, _t, dt) => {
            acc += dt;
            if (acc < 0.09) return;
            acc = 0;
            const k = key === "*" ? rng.pick(["KeyK", "KeyJ", "Space"]) : key;
            if (k === "Space") inp.actionP = true;
            else inp.pressed.push(k);
          }, 400);
          expect(g.done).toBe(true);
          expect(g.outcome().success).toBe(false);
          scores.push(g.outcome().score);
        }
        rows.push(`tier ${tier} | spam ${name.padEnd(5)} | min ${Math.min(...scores)} | med ${median(scores)} | max ${Math.max(...scores)}`);
        expect(median(scores)).toBeLessThan(700);
      }
    }
    console.log(`\n[sword] bấm bừa\n${rows.join("\n")}`);
  });

  it("chém bừa lúc hình nhân ra đòn thì bị phản mất tim", () => {
    const g = new SwordGame(testEnv(3, 0));
    let hit = false;
    runMini(g, (gg, inp) => {
      const inc = gg.incoming();
      if (inc && !hit && inc.age > 0.2) {
        hit = true;
        inp.downP = true;
      }
    }, 3.6);
    expect(g.hearts).toBe(2);
    expect(g.hurts).toBe(1);
  });

  it("không có finishEarly, không có loot; events báo đúng số lần Đỡ Hoàn Hảo", () => {
    const { g, out } = play(11, 1, SKILLS[3]);
    expect((g as { finishEarly?: unknown }).finishEarly).toBeUndefined();
    expect(out.loot).toBeUndefined();
    expect(out.gold).toBeUndefined();
    expect(out.events).toEqual([{ type: "parry", n: g.perfects }]);
    expect(g.perfects).toBeGreaterThan(0);
    expect(out.stats.length).toBeGreaterThanOrEqual(3);
    expect(out.stats.length).toBeLessThanOrEqual(5);
    expect(Number.isInteger(out.score)).toBe(true);
  });

  it("render không ném lỗi ở nhiều thời điểm và nhiều khung nhìn", () => {
    const ctx = stubCtx();
    for (const tier of [0, 2]) {
      const g = create(testEnv(8, tier)) as SwordGame;
      g.render(ctx, VIEWS[0], 0);
      const bot = swordBot(SKILLS[1], 99);
      let frame = 0;
      runMini(g, (gg, inp, t, dt) => {
        bot(gg, inp, t, dt);
        if (frame++ % 7 === 0) expect(() => gg.render(ctx, VIEWS[frame % 3], t)).not.toThrow();
      }, 400);
      expect(g.done).toBe(true);
      expect(() => g.render(ctx, VIEWS[1], 99)).not.toThrow();
    }
    // người chơi cầm kiếm lớn / cung / khiên cũng vẽ được
    for (const kind of ["greatsword", "bow", "sword", "staff"] as const) {
      const env = testEnv(2, 1);
      env.outfit = {
        weapon: { kind, tier: 2, blade: "#cfd8e6", trim: "#f2c14e", gem: "#7ee0ff" },
        offhand: kind === "sword" ? { kind: "shield", tier: 1, main: "#8fb7ff", trim: "#f2c14e", emblem: "#ffffff" } : null,
      };
      const g = new SwordGame(env);
      const bot = swordBot(SKILLS[2], 5);
      let frame = 0;
      runMini(g, (gg, inp, t, dt) => {
        bot(gg, inp, t, dt);
        if (frame++ % 5 === 0) gg.render(ctx, VIEWS[0], t);
      }, 20);
    }
  });

  it("bảng cân bằng điểm theo tay nghề × độ khó", () => {
    const rows: string[] = [];
    const med: number[][] = [];
    for (const tier of [0, 1, 2]) {
      med.push([]);
      for (const s of SKILLS) {
        const scores: number[] = [];
        let wins = 0;
        let secs = 0;
        let lessons = 0;
        for (let seed = 1; seed <= 20; seed++) {
          const r = play(seed * 31 + tier, tier, s);
          scores.push(r.out.score);
          secs += r.g.t;
          lessons += r.g.lessonsDone;
          if (r.out.success) wins += 1;
        }
        med[tier].push(median(scores));
        rows.push(
          `tier ${tier} | ${s.name.padEnd(12)} | min ${String(Math.min(...scores)).padStart(5)} | med ${String(median(scores)).padStart(5)} | max ${String(Math.max(...scores)).padStart(5)} | thắng ${wins}/20 | bài ${(lessons / 20).toFixed(1)} | ${(secs / 20).toFixed(0)}s`,
        );
      }
    }
    console.log(`\n[sword] bảng bot\n${rows.join("\n")}`);
    // tay nghề cao hơn thì điểm trung vị phải cao hơn ở mọi độ khó
    for (const m of med) {
      for (let i = 1; i < 4; i++) expect(m[i]).toBeGreaterThan(m[i - 1]);
      expect(m[4]).toBeGreaterThan(m[3] * 0.95);
    }
  });
});
