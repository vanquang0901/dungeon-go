import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { BREW_RECIPES, brewQuality } from "../meta/crafting";
import type { Ctx } from "../render/draw";
import { AlchemyGame, create } from "./alchemy";
import { clearEdges, runMini, testEnv } from "./testkit";
import { emptyMiniInput, type MiniInput, type MiniOptions, type MiniView } from "./types";

/* ------------------------------ ctx + bot giả ------------------------------ */

function fakeCtx(): Ctx {
  const grad = { addColorStop() {} };
  const store: Record<string, unknown> = {};
  return new Proxy(store, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
      if (k === "measureText") return () => ({ width: 10 });
      return () => {};
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as Ctx;
}

const VIEWS: MiniView[] = [
  { left: 0, top: 0, right: 1280, bottom: 720, scale: 1 },
  { left: -220, top: 0, right: 1500, bottom: 720, scale: 0.8 },
  { left: 0, top: -140, right: 1280, bottom: 860, scale: 0.6 },
];

interface Skill {
  name: string;
  /** Sai số canh nhịp khi thả (giây, độ lệch chuẩn) và thời gian đọc kệ. */
  dropSd: number;
  think: number;
  wrongP: number;
  /** Giữ lửa: độ trễ phản xạ, mức bù trễ, sai số ước lượng vạch, tần suất lơ đễnh. */
  heatDelay: number;
  heatComp: number;
  heatNoise: number;
  lapseRate: number;
  lapseLen: number;
  /** Khuấy: sai số nhịp, tỉ lệ bấm nhầm hướng, tỉ lệ bỏ lỡ. */
  stirSd: number;
  wrongDirP: number;
  skipP: number;
}

const SKILLS: Skill[] = [
  { name: "mới chơi", dropSd: 0.36, think: 1.5, wrongP: 0.3, heatDelay: 0.38, heatComp: 0.3, heatNoise: 0.1, lapseRate: 0.5, lapseLen: 0.5, stirSd: 0.2, wrongDirP: 0.15, skipP: 0.08 },
  { name: "bình thường", dropSd: 0.2, think: 1, wrongP: 0.1, heatDelay: 0.26, heatComp: 0.6, heatNoise: 0.06, lapseRate: 0.25, lapseLen: 0.4, stirSd: 0.12, wrongDirP: 0.05, skipP: 0.02 },
  { name: "khá", dropSd: 0.11, think: 0.7, wrongP: 0.02, heatDelay: 0.18, heatComp: 0.85, heatNoise: 0.035, lapseRate: 0.1, lapseLen: 0.3, stirSd: 0.07, wrongDirP: 0.015, skipP: 0 },
  { name: "giỏi", dropSd: 0.07, think: 0.5, wrongP: 0, heatDelay: 0.12, heatComp: 1, heatNoise: 0.015, lapseRate: 0.03, lapseLen: 0.25, stirSd: 0.045, wrongDirP: 0.005, skipP: 0 },
  { name: "hoàn hảo", dropSd: 0, think: 0.3, wrongP: 0, heatDelay: 0, heatComp: 1, heatNoise: 0, lapseRate: 0, lapseLen: 0, stirSd: 0, wrongDirP: 0, skipP: 0 },
];

function pressDir(inp: MiniInput, d: number) {
  inp.leftP = d === 0;
  inp.upKeyP = d === 1;
  inp.rightKeyP = d === 2;
  inp.downKeyP = d === 3;
}

/** Bot có độ trễ phản xạ và tỉ lệ sai giống người chơi ở mức tay nghề `skill`. */
function bot(skill: Skill, seed: number) {
  const r = new Rng(seed * 7919 + 13);
  const gauss = () => {
    let s = 0;
    for (let i = 0; i < 6; i++) s += r.next();
    return (s - 3) / Math.SQRT1_2;
  };
  let key = "";
  let plan = -1;
  let wrongAt = -1;
  let hist: { h: number; v: number; c: number }[] = [];
  let ai = -1;
  let aPlan = 0;
  let aDir = 0;
  let skip = false;
  let lapse = 0;
  let held = false;
  return (g: AlchemyGame, inp: MiniInput, t: number, dt: number) => {
    inp.action = false;
    if (g.wait > 0) return;
    if (g.phase === "drop") {
      const k = `d${g.step}`;
      if (k !== key) {
        key = k;
        plan = -1;
        wrongAt = r.chance(skill.wrongP) ? skill.think * 0.6 : -1;
      }
      if (wrongAt >= 0 && g.dropT >= wrongAt) {
        const w = g.slots.findIndex((s) => !s.used && g.ings[s.ing] !== g.ings[g.step]);
        if (w >= 0) inp.num = w + 1;
        wrongAt = -1;
        return;
      }
      if (plan < 0 && g.dropT >= skill.think) {
        let eta = g.nextGreenIn();
        if (eta < 0.3) eta += g.period;
        plan = g.dropT + eta + gauss() * skill.dropSd;
      }
      if (plan >= 0 && g.dropT >= plan) {
        inp.num = g.nextSlot() + 1;
        plan = 1e9;
      }
    } else if (g.phase === "heat") {
      const k = `h${g.step}`;
      if (k !== key) {
        key = k;
        hist = [];
      }
      hist.push({ h: g.heat, v: g.heatV, c: g.bandCenter() });
      const o = hist[Math.max(0, hist.length - 1 - Math.round(skill.heatDelay / dt))];
      if (lapse > 0) lapse -= dt;
      else {
        held = o.h + o.v * (skill.heatDelay * skill.heatComp + 0.05) < o.c + Math.sin(t * 2.3 + seed) * skill.heatNoise;
        if (r.chance(skill.lapseRate * dt)) lapse = skill.lapseLen;
      }
      inp.action = held;
    } else if (g.phase === "stir") {
      const a = g.arrows[g.cur];
      if (!a) return;
      if (g.cur !== ai) {
        ai = g.cur;
        skip = r.chance(skill.skipP);
        aDir = r.chance(skill.wrongDirP) ? (a.dir + 1 + r.int(0, 2)) % 4 : a.dir;
        aPlan = a.at + gauss() * skill.stirSd;
      }
      if (!skip && g.stirT >= aPlan && g.stirT >= a.at - 0.95) pressDir(inp, aDir);
    }
  };
}

function play(skill: Skill, seed: number, options: MiniOptions = {}) {
  const g = new AlchemyGame(testEnv(seed, 0, { recipe: BREW_RECIPES[seed % BREW_RECIPES.length].id, ...options }));
  const secs = runMini(g, bot(skill, seed), 200);
  return { g, secs, out: g.outcome() };
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/* ---------------------------------- test ---------------------------------- */

describe("mini/alchemy", () => {
  beforeAll(() => {
    // drawGlow/paintMoon cần document.createElement("canvas")
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
  });
  afterAll(() => vi.unstubAllGlobals());

  it("cùng seed + cùng input cho cùng kết quả", () => {
    for (const sk of [SKILLS[0], SKILLS[2]]) {
      const a = play(sk, 21);
      const b = play(sk, 21);
      expect(a.out).toEqual(b.out);
      expect(a.secs).toBe(b.secs);
    }
    expect(play(SKILLS[1], 3).out.score).not.toBe(play(SKILLS[1], 4).out.score);
  });

  it("không bấm gì vẫn tự kết thúc trong thời gian hữu hạn và bị hỏng mẻ", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = new AlchemyGame(testEnv(seed, 0, { recipe: "potion_def" }));
      const secs = runMini(g, () => {}, 300);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(75);
      const o = g.outcome();
      expect(o.success).toBe(false);
      expect(o.score).toBeLessThan(40);
      expect(brewQuality(o.score)).toBe(-1);
    }
  });

  it("bot chơi tốt đạt success và hơn hẳn bot chơi kém", () => {
    const good: number[] = [];
    const bad: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const a = play(SKILLS[3], seed);
      expect(a.out.success).toBe(true);
      expect(a.secs).toBeLessThan(70);
      good.push(a.out.score);
      bad.push(play(SKILLS[0], seed).out.score);
    }
    expect(Math.min(...good)).toBeGreaterThanOrEqual(85);
    expect(median(good) - median(bad)).toBeGreaterThanOrEqual(30);
  });

  it("độ chuẩn là số nguyên 0..100, có đủ stats và không trả loot/events", () => {
    for (const sk of SKILLS) {
      const { out } = play(sk, 9);
      expect(Number.isInteger(out.score)).toBe(true);
      expect(out.score).toBeGreaterThanOrEqual(0);
      expect(out.score).toBeLessThanOrEqual(100);
      expect(out.success).toBe(out.score >= 40);
      expect(out.stats.length).toBeGreaterThanOrEqual(3);
      expect(out.stats.length).toBeLessThanOrEqual(5);
      for (const s of out.stats) expect(s.label.length * s.value.length).toBeGreaterThan(0);
      expect(out.loot).toBeUndefined();
      expect(out.events).toBeUndefined();
      expect(out.gold).toBeUndefined();
    }
    expect(play(SKILLS[4], 5).out.score).toBe(100);
  });

  it("phân bố độ chuẩn theo tay nghề nằm đúng dải (≥ 12 seed mỗi mức)", () => {
    const bands: [number, number][] = [[42, 64], [62, 82], [82, 94], [92, 100], [98, 100]];
    SKILLS.forEach((sk, i) => {
      const scores: number[] = [];
      for (let seed = 1; seed <= 24; seed++) scores.push(play(sk, seed).out.score);
      const m = median(scores);
      expect(m, `${sk.name}: ${scores.join(",")}`).toBeGreaterThanOrEqual(bands[i][0]);
      expect(m, `${sk.name}: ${scores.join(",")}`).toBeLessThanOrEqual(bands[i][1]);
    });
  });

  it("finishEarly chốt ngay, giữ phần đã làm và tính phần còn lại là trượt", () => {
    const full = play(SKILLS[4], 8).out.score;
    const g = new AlchemyGame(testEnv(8, 0, { recipe: BREW_RECIPES[8 % BREW_RECIPES.length].id }));
    const drive = bot(SKILLS[4], 8);
    const inp = emptyMiniInput();
    let t = 0;
    // chơi hết hai nguyên liệu đầu (thả + giữ lửa) rồi bỏ dở
    while (!(g.phase === "drop" && g.step === 2) && t < 60) {
      clearEdges(inp);
      drive(g, inp, t, 1 / 60);
      g.update(1 / 60, inp);
      t += 1 / 60;
    }
    const before = g.accuracy;
    expect(before).toBeGreaterThan(30);
    g.finishEarly();
    expect(g.done).toBe(true);
    const o = g.outcome();
    expect(o.score).toBe(before);
    expect(o.score).toBeLessThan(full);
    expect(o.success).toBe(o.score >= 40);
    // gọi lại hoặc update tiếp không làm đổi kết quả
    g.finishEarly();
    g.update(1 / 60, inp);
    expect(g.outcome().score).toBe(before);

    const fresh = new AlchemyGame(testEnv(2, 0, {}));
    fresh.finishEarly();
    expect(fresh.done).toBe(true);
    expect(fresh.outcome()).toMatchObject({ score: 0, success: false });
  });

  it("finishEarly giữa lúc giữ lửa vẫn tính phần lửa đã giữ", () => {
    const g = new AlchemyGame(testEnv(4, 0, { recipe: "potion_hp" }));
    const drive = bot(SKILLS[4], 4);
    const inp = emptyMiniInput();
    let t = 0;
    while (!(g.phase === "heat" && g.heatT > 2.5) && t < 30) {
      clearEdges(inp);
      drive(g, inp, t, 1 / 60);
      g.update(1 / 60, inp);
      t += 1 / 60;
    }
    const dropOnly = Math.round(100 * 0.35 * g.dropPart);
    g.finishEarly();
    expect(g.outcome().score).toBeGreaterThan(dropOnly);
  });

  it("thả sai nguyên liệu bị phạt nhưng vẫn được thử lại; thả lúc bong bóng xanh là Hoàn Hảo", () => {
    const run = (wrongFirst: boolean) => {
      const g = new AlchemyGame(testEnv(11, 0, { recipe: "potion_luck" }));
      const inp = emptyMiniInput();
      let didWrong = !wrongFirst;
      for (let i = 0; i < 600 && g.dropVals.length === 0; i++) {
        clearEdges(inp);
        if (!didWrong && g.dropT > 0.2) {
          inp.num = g.slots.findIndex((s) => g.ings[s.ing] !== g.ings[0]) + 1;
          didWrong = true;
        } else if (didWrong && g.greenness() > 0.97 && g.dropT > 0.4) inp.num = g.nextSlot() + 1;
        g.update(1 / 60, inp);
      }
      return g;
    };
    const clean = run(false);
    const sloppy = run(true);
    expect(clean.dropVals[0]).toBe(1);
    expect(clean.perfects).toBe(1);
    expect(sloppy.wrongPicks).toBe(1);
    expect(sloppy.dropVals[0]).toBeCloseTo(0.75, 5);
    expect(sloppy.slots.filter((s) => s.used).length).toBe(1);
  });

  it("bấm chuột vào đĩa cũng thả được; công thức có nguyên liệu trùng nhận đĩa nào cũng đúng", () => {
    const g = new AlchemyGame(testEnv(6, 0, { recipe: "potion_hp" }));
    // potion_hp: Thảo Dược, Tinh Chất Slime, Thảo Dược → chọn đĩa Thảo Dược thứ hai trên kệ
    const herbSlots = g.slots.map((s, k) => (g.ings[s.ing] === "herb" ? k : -1)).filter((k) => k >= 0);
    expect(herbSlots.length).toBe(2);
    const inp = emptyMiniInput();
    inp.mx = [450, 640, 830][herbSlots[1]];
    inp.my = 150;
    inp.downP = true;
    g.update(1 / 60, inp);
    expect(g.dropVals.length).toBe(1);
    expect(g.wrongPicks).toBe(0);
  });

  it("chế độ thử nghiệm dùng đúng thứ tự người chơi chọn; thiếu công thức thì dùng công thức đầu", () => {
    const exp = new AlchemyGame(testEnv(3, 0, { experiment: ["magic_crystal", "fish_meat", "copper_ore"] }));
    expect(exp.experiment).toBe(true);
    expect(exp.ings).toEqual(["magic_crystal", "fish_meat", "copper_ore"]);
    expect(exp.recipe).toBeNull();
    const known = new AlchemyGame(testEnv(3, 0, { recipe: "elemental" }));
    expect(known.ings).toEqual(["magic_crystal", "nature_essence", "slime_essence"]);
    const broken: MiniOptions[] = [{}, { recipe: "khong_co" }, { experiment: ["herb"] }, { experiment: "herb" }];
    for (const opts of broken) {
      const g = new AlchemyGame(testEnv(3, 0, opts));
      expect(g.experiment).toBe(false);
      expect(g.ings).toEqual([...BREW_RECIPES[0].ingredients]);
    }
    const o = runMini(exp, bot(SKILLS[3], 3), 200);
    expect(o).toBeLessThan(70);
    expect(exp.outcome().detail).toMatchObject({ experiment: true, recipe: null });
  });

  it("khuấy: sai hướng, quá sớm hoặc để trễ đều là trượt", () => {
    const toStir = () => {
      const g = new AlchemyGame(testEnv(13, 0, {}));
      const drive = bot(SKILLS[4], 13);
      const inp = emptyMiniInput();
      let t = 0;
      while (g.phase !== "stir" && t < 60) {
        clearEdges(inp);
        drive(g, inp, t, 1 / 60);
        g.update(1 / 60, inp);
        t += 1 / 60;
      }
      return { g, inp };
    };
    // bấm bừa liên tục một hướng: gần như toàn trượt
    const mash = toStir();
    while (!mash.g.done) {
      clearEdges(mash.inp);
      mash.inp.action = false;
      pressDir(mash.inp, 0);
      mash.g.update(1 / 60, mash.inp);
    }
    expect(mash.g.stirPart).toBeLessThan(0.15);
    // không bấm: mọi mũi tên trễ
    const idle = toStir();
    while (!idle.g.done) {
      clearEdges(idle.inp);
      idle.inp.action = false;
      idle.g.update(1 / 60, idle.inp);
    }
    expect(idle.g.stirPart).toBe(0);
    expect(idle.g.arrows.length).toBeGreaterThanOrEqual(8);
    expect(idle.g.arrows.length).toBeLessThanOrEqual(10);
    expect(idle.g.arrows.every((a) => a.judge === "miss")).toBe(true);
  });

  it("render không ném lỗi ở mọi công đoạn và mọi tỉ lệ khung hình", () => {
    const ctx = fakeCtx();
    const modes: MiniOptions[] = [{ recipe: "potion_atk" }, { experiment: ["fish_scale", "pearl", "wood"] }];
    for (const options of modes) {
      for (const sk of [SKILLS[0], SKILLS[4]]) {
        const g = new AlchemyGame(testEnv(17, 0, options));
        const drive = bot(sk, 17);
        const inp = emptyMiniInput();
        const seen = new Set<string>();
        let t = 0;
        let frame = 0;
        expect(() => g.render(ctx, VIEWS[0], 0)).not.toThrow();
        while (!g.done && t < 120) {
          clearEdges(inp);
          drive(g, inp, t, 1 / 60);
          g.update(1 / 60, inp);
          t += 1 / 60;
          frame += 1;
          if (frame % 9 === 0) {
            seen.add(g.phase);
            expect(() => g.render(ctx, VIEWS[frame % 3], t)).not.toThrow();
          }
        }
        expect(() => g.render(ctx, VIEWS[1], t)).not.toThrow();
        expect([...seen].sort()).toEqual(["drop", "end", "heat", "stir"]);
      }
    }
    // hỏng mẻ + kết thúc sớm cũng vẽ được
    const idle = new AlchemyGame(testEnv(1, 0, {}));
    runMini(idle, (g, _inp, t) => {
      if (Math.round(t * 60) % 30 === 0) g.render(ctx, VIEWS[2], t);
    }, 120);
    expect(() => idle.render(ctx, VIEWS[0], 99)).not.toThrow();
  });

  it("factory `create` trả về đúng mini game", () => {
    const g = create(testEnv(1, 0, {}));
    expect(g).toBeInstanceOf(AlchemyGame);
    expect(typeof g.finishEarly).toBe("function");
    expect(g.done).toBe(false);
  });
});
