import { describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { ArcheryGame, ARMOR_POWER, ARROWS, create, DURATION, T_FULL, type Target } from "./archery";
import { runMini, testEnv } from "./testkit";
import type { MiniInput, MiniView } from "./types";

/* ------------------------------ bot bắn cung ------------------------------ */

interface Skill {
  name: string;
  /** Sai số ngắm (px, độ lệch chuẩn). */
  aim: number;
  /** Khoảng hệ số đón đầu so với mức đúng. */
  lead: [number, number];
  /** Sai số thời điểm thả dây (giây) quanh giữa điểm ngọt. */
  hold: number;
  /** Tỉ lệ thả non tay. */
  early: number;
  /** Giây nghỉ giữa hai phát (tìm bia + lắp tên). */
  think: number;
  /** Tỉ lệ chọn nhầm bù nhìn dân làng. */
  mistake: number;
  /** Mức bù gió 0..1. */
  wind: number;
  /** Biết ưu tiên bia vàng. */
  greedy: boolean;
}

export const SKILLS: Skill[] = [
  { name: "mới chơi", aim: 24, lead: [0, 0.6], hold: 0.26, early: 0.35, think: 1.5, mistake: 0.12, wind: 0, greedy: false },
  { name: "bình thường", aim: 14, lead: [0.5, 1.15], hold: 0.14, early: 0.12, think: 1.1, mistake: 0.05, wind: 0.4, greedy: false },
  { name: "khá", aim: 8.5, lead: [0.8, 1.1], hold: 0.08, early: 0.03, think: 0.8, mistake: 0.02, wind: 0.75, greedy: true },
  { name: "giỏi", aim: 5, lead: [0.93, 1.05], hold: 0.04, early: 0, think: 0.55, mistake: 0.004, wind: 0.92, greedy: true },
  { name: "hoàn hảo", aim: 1.5, lead: [1, 1], hold: 0, early: 0, think: 0.4, mistake: 0, wind: 1, greedy: true },
];

const gauss = (rng: Rng) => (rng.next() + rng.next() + rng.next() + rng.next() - 2) * 1.73;

/** Bot mô phỏng một người chơi: chọn bia, kéo dây, đón đầu, thả. */
export function archer(skill: Skill, seed: number) {
  const rng = new Rng(seed * 7919 + 13);
  let wait = 0.4 + rng.range(0, skill.think * 0.5);
  let target: Target | null = null;
  let plan = 0;
  let cx = 640;
  let cy = 340;
  const pick = (g: ArcheryGame) => {
    const up = g.targets.filter((t) => t.state === "up" || t.state === "rise");
    const real = up.filter((t) => t.kind !== "villager");
    const vil = up.filter((t) => t.kind === "villager");
    if (vil.length && rng.chance(skill.mistake)) return rng.pick(vil);
    if (!real.length) return null;
    if (skill.greedy) {
      const gold = real.filter((t) => t.kind === "gold");
      if (gold.length) return gold[0];
    }
    return rng.pick(real);
  };
  return (g: ArcheryGame, inp: MiniInput, _t: number, dt: number) => {
    inp.mx = cx;
    inp.my = cy;
    if (!g.drawing) {
      inp.down = false;
      wait -= dt;
      if (wait > 0 || !g.canDraw) return;
      target = pick(g);
      if (!target) return;
      const [s0, s1] = g.sweet;
      const mid = (s0 + Math.min(s1, s0 + 0.5)) / 2;
      plan = rng.chance(skill.early) ? T_FULL * rng.range(0.35, 0.85) : Math.max(0.12, mid + gauss(rng) * skill.hold);
      // người mới thường quên kéo căng khi gặp bia giáp
      if (target.kind === "armor" && skill.early < 0.2) plan = Math.max(plan, T_FULL * ARMOR_POWER + 0.03);
      inp.down = true;
      return;
    }
    inp.down = true;
    // bia biến mất giữa chừng thì đổi mục tiêu
    if (target && !(target.state === "up" || target.state === "rise") && skill.aim < 20) target = pick(g) ?? target;
    if (target) {
      const f = g.faceOf(target);
      const power = Math.min(1, plan / T_FULL);
      const left = Math.max(0, plan - g.hold);
      const tof = g.flightTime(target.row, power);
      const lead = rng.range(skill.lead[0], skill.lead[1]);
      cx = f.x + target.vx * (left + tof * lead) - g.windDrift(target.row) * skill.wind;
      cy = f.y;
      inp.mx = cx;
      inp.my = cy;
    }
    if (g.hold + dt >= plan) {
      inp.mx = cx + gauss(rng) * skill.aim;
      inp.my = cy + gauss(rng) * skill.aim;
      inp.down = false;
      inp.upP = true;
      wait = skill.think * rng.range(0.7, 1.3);
      target = null;
    }
  };
}

function play(seed: number, tier: number, skill: Skill) {
  const g = new ArcheryGame(testEnv(seed, tier));
  const secs = runMini(g, archer(skill, seed), 200);
  return { g, out: g.outcome(), secs };
}

/** Tắt bộ sinh bia để kiểm tra từng loại bia một cách cô lập. */
const noSpawn = (g: ArcheryGame) => {
  (g as unknown as { spawnT: number }).spawnT = 1e9;
};

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/* -------------------------------- ctx giả -------------------------------- */

function fakeCtx(): CanvasRenderingContext2D {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(_t, prop) {
      if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => grad;
      if (prop === "measureText") return () => ({ width: 10 });
      return () => {};
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
}

const VIEW: MiniView = { left: -120, top: -40, right: 1400, bottom: 760, scale: 1 };

/* --------------------------------- kiểm thử ------------------------------- */

describe("Trường Bắn Cung", () => {
  it("cùng seed và cùng input cho cùng kết quả", () => {
    const a = play(11, 1, SKILLS[2]).out;
    const b = play(11, 1, SKILLS[2]).out;
    expect(a).toEqual(b);
    expect(play(12, 1, SKILLS[2]).out).not.toEqual(a);
  });

  it("không bấm gì vẫn tự kết thúc khi hết 60 giây", () => {
    const g = create(testEnv(3, 0)) as ArcheryGame;
    const secs = runMini(g, () => {}, 200);
    expect(g.done).toBe(true);
    expect(secs).toBeGreaterThan(DURATION);
    expect(secs).toBeLessThan(DURATION + 4);
    const out = g.outcome();
    expect(out.score).toBe(0);
    expect(out.success).toBe(false);
    expect(g.arrows).toBe(ARROWS);
  });

  it("hết 24 mũi tên thì kết thúc sớm", () => {
    const { g, secs } = play(5, 0, SKILLS[4]);
    expect(g.done).toBe(true);
    expect(g.arrows).toBe(0);
    expect(g.fired).toBe(ARROWS);
    expect(secs).toBeLessThan(DURATION);
  });

  it("chạm nhẹ chuột không tốn mũi tên", () => {
    const g = new ArcheryGame(testEnv(4, 0));
    runMini(g, (_g, inp, t) => {
      const k = Math.floor(t * 60) % 30;
      inp.down = k < 3;
      inp.upP = k === 3;
    }, 5);
    expect(g.arrows).toBe(ARROWS);
    expect(g.fired).toBe(0);
  });

  it("bot giỏi đạt success và hơn hẳn bot mới chơi", () => {
    for (const tier of [0, 1, 2]) {
      const good = [1, 2, 3, 4, 5].map((s) => play(s, tier, SKILLS[3]).out);
      const bad = [1, 2, 3, 4, 5].map((s) => play(s, tier, SKILLS[0]).out);
      expect(good.every((o) => o.success)).toBe(true);
      expect(median(good.map((o) => o.score))).toBeGreaterThan(median(bad.map((o) => o.score)) * 3);
    }
  });

  it("bia giáp chỉ vỡ khi kéo căng, bù nhìn bị trừ điểm", () => {
    // bắn thẳng vào từng loại bia bằng cách đặt bia thủ công
    const shoot = (kind: Target["kind"], hold: number) => {
      const g = new ArcheryGame(testEnv(9, 0));
      noSpawn(g);
      const t: Target = { id: 999, kind, mode: "post", row: 0, slot: 2, x: 640, vx: 0, state: "up", t: 0, stay: 99, ring: 0, shake: 0, seed: 1, arrows: [] };
      g.targets.push(t);
      g.score = 500;
      const f = g.faceOf(t);
      runMini(g, (_g, inp, time) => {
        inp.mx = f.x;
        inp.my = f.y;
        inp.down = time < hold;
        inp.upP = time >= hold && time < hold + 1 / 60;
      }, 2);
      return g;
    };
    const weak = shoot("armor", 0.3);
    expect(weak.armorBreaks).toBe(0);
    expect(weak.hits).toBe(0);
    const strong = shoot("armor", 0.7);
    expect(strong.armorBreaks).toBe(1);
    expect(strong.score).toBeGreaterThan(500);
    const vil = shoot("villager", 0.7);
    expect(vil.villagerHits).toBe(1);
    expect(vil.score).toBe(400);
    expect(vil.combo).toBe(0);
    const bull = shoot("plain", 0.7);
    expect(bull.bulls).toBe(1);
    expect(bull.score).toBe(600);
  });

  it("bia chạy xa phải ngắm đón đầu", () => {
    const run = (lead: boolean) => {
      const g = new ArcheryGame(testEnv(9, 0));
      noSpawn(g);
      const t: Target = { id: 999, kind: "plain", mode: "rail", row: 2, slot: -1, x: 400, vx: 70, state: "up", t: 0, stay: 99, ring: 0, shake: 0, seed: 1, arrows: [] };
      g.targets.push(t);
      runMini(g, (gg, inp, time) => {
        const f = gg.faceOf(t);
        inp.mx = f.x + (lead ? t.vx * (Math.max(0, 0.7 - time) + gg.flightTime(2)) : 0);
        inp.my = f.y;
        inp.down = time < 0.7;
        inp.upP = time >= 0.7 && time < 0.7 + 1 / 60;
      }, 2.5);
      return g;
    };
    expect(run(true).bulls).toBe(1);
    expect(run(false).hits).toBe(0);
  });

  it("không có loot, events đúng định dạng", () => {
    const { out, g } = play(21, 2, SKILLS[3]);
    expect(out.loot).toBeUndefined();
    expect(out.gold).toBeUndefined();
    expect(out.events).toEqual([{ type: "bullseye", n: g.bulls }]);
    expect(out.stats.length).toBeGreaterThanOrEqual(3);
    expect(out.stats.length).toBeLessThanOrEqual(5);
    expect(out.success).toBe(g.hits >= 10);
  });

  it("render không ném lỗi ở nhiều thời điểm", () => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
    try {
      const ctx = fakeCtx();
      for (const tier of [0, 2]) {
        const g = new ArcheryGame(testEnv(31, tier));
        const drive = archer(SKILLS[1], 31);
        let next = 0;
        runMini(g, (gg, inp, t, dt) => {
          drive(gg, inp, t, dt);
          if (t >= next) {
            next += 0.37;
            expect(() => gg.render(ctx, VIEW, t)).not.toThrow();
          }
        }, 200);
        expect(() => g.render(ctx, VIEW, 99)).not.toThrow();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Trường Bắn Cung: cân bằng điểm bằng bot", () => {
  it("năm mức tay nghề cho điểm tăng dần ở cả ba độ khó", () => {
    const rows: string[] = [];
    for (const tier of [0, 1, 2]) {
      const meds: number[] = [];
      for (const sk of SKILLS) {
        const scores: number[] = [];
        let ok = 0;
        for (let seed = 1; seed <= 12; seed++) {
          const { out } = play(seed * 31 + tier, tier, sk);
          scores.push(out.score);
          if (out.success) ok++;
        }
        scores.sort((a, b) => a - b);
        meds.push(median(scores));
        rows.push(`tier ${tier} ${sk.name.padEnd(12)} min ${String(scores[0]).padStart(5)} med ${String(median(scores)).padStart(5)} max ${String(scores[scores.length - 1]).padStart(5)} success ${ok}/12`);
      }
      // bốn mức đầu phải tăng rõ; "hoàn hảo" chỉ cần không kém "giỏi" quá xa
      for (let i = 1; i < 4; i++) expect(meds[i]).toBeGreaterThan(meds[i - 1]);
      expect(meds[4]).toBeGreaterThan(meds[3] * 0.85);
    }
    console.log(rows.join("\n"));
  });
});
