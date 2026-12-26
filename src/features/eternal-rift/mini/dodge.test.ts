import { describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { clampArena, create, DodgeGame, SPEEDS, WAVE_T, WAVES } from "./dodge";
import { runMini, testEnv } from "./testkit";
import type { MiniInput, MiniView } from "./types";

/* ------------------------------- bot né tránh ------------------------------ */

interface Skill {
  name: string;
  /** Giây giữa hai lần quyết định (độ trễ phản xạ). */
  react: number;
  /** Nhìn trước được bao xa (giây). */
  horizon: number;
  /** Tỉ lệ quyết định bừa. */
  err: number;
  /** Khoảng cách an toàn muốn giữ (đơn vị sàn). */
  pad: number;
  /** Tỉ lệ nhớ dùng lướt khi bị dồn. */
  dash: number;
}

export const SKILLS: Skill[] = [
  { name: "mới chơi", react: 0.42, horizon: 0.32, err: 0.2, pad: 0, dash: 0.1 },
  { name: "bình thường", react: 0.28, horizon: 0.5, err: 0.09, pad: 2, dash: 0.4 },
  { name: "khá", react: 0.17, horizon: 0.7, err: 0.035, pad: 4, dash: 0.75 },
  { name: "giỏi", react: 0.1, horizon: 0.9, err: 0.008, pad: 6, dash: 0.95 },
  { name: "hoàn hảo", react: 0.05, horizon: 1.1, err: 0, pad: 6, dash: 1 },
];

const DIRS: [number, number][] = [[0, 0]];
for (let i = 0; i < 8; i++) DIRS.push([Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const STEP = 0.06;

/** Chạy thẳng theo một hướng thì sống được bao lâu (tối đa `horizon`), và kết thúc ở đâu. */
function survive(g: DodgeGame, dx: number, dy: number, horizon: number, pad: number, from = 0, x0 = g.px, y0 = g.py) {
  let x = x0;
  let y = y0;
  for (let t = from + STEP; t <= from + horizon + 1e-6; t += STEP) {
    [x, y] = clampArena(x + dx * SPEEDS.walk * STEP, y + dy * SPEEDS.walk * STEP);
    if (g.threat(x, y, t, pad)) return { t: t - STEP - from, x, y };
  }
  return { t: horizon, x, y };
}

/** Bot né: định kỳ chọn hướng sống lâu nhất, lướt khi mọi hướng đều sắp trúng đòn. */
export function dodger(skill: Skill, seed: number) {
  const rng = new Rng(seed * 104729 + 7);
  let wait = 0;
  let cur: [number, number] = [0, 0];
  return (g: DodgeGame, inp: MiniInput, _t: number, dt: number) => {
    wait -= dt;
    if (wait <= 0) {
      wait = skill.react * rng.range(0.8, 1.2);
      if (rng.chance(skill.err)) cur = rng.pick(DIRS);
      else {
        let best = -1e9;
        let bestT = 0;
        for (const d of DIRS) {
          const s = survive(g, d[0], d[1], skill.horizon, skill.pad);
          // sống lâu nhất; hoà thì ưu tiên gần tâm sân và giữ hướng cũ
          const score = s.t * 1000 - Math.hypot(s.x, s.y * 1.4) * 0.25 + (d === cur ? 12 : 0) - (d[0] === 0 && d[1] === 0 ? 0 : 6);
          if (score > best) {
            best = score;
            bestT = s.t;
            cur = d;
          }
        }
        // bị dồn: lướt xuyên qua nếu chỗ đáp an toàn
        if (bestT < 0.2 && g.dashReady && rng.chance(skill.dash)) {
          let bd = -1;
          let pick: [number, number] | null = null;
          for (let i = 1; i < DIRS.length; i++) {
            const d = DIRS[i];
            const [lx, ly] = clampArena(g.px + d[0] * SPEEDS.dash * SPEEDS.dashTime, g.py + d[1] * SPEEDS.dash * SPEEDS.dashTime);
            let after = 0;
            for (const e of DIRS) after = Math.max(after, survive(g, e[0], e[1], 0.5, skill.pad, SPEEDS.dashInv, lx, ly).t);
            if (g.threat(lx, ly, SPEEDS.dashInv, skill.pad)) after = -1;
            if (after > bd) {
              bd = after;
              pick = d;
            }
          }
          if (pick && bd > bestT) {
            cur = pick;
            inp.actionP = true;
          }
        }
      }
    }
    inp.moveX = cur[0];
    inp.moveY = cur[1];
  };
}

function play(seed: number, tier: number, skill: Skill) {
  const g = new DodgeGame(testEnv(seed, tier));
  const secs = runMini(g, dodger(skill, seed), 300);
  return { g, out: g.outcome(), secs };
}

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

describe("Đấu Trường Né Tránh", () => {
  it("cùng seed và cùng input cho cùng kết quả", () => {
    const a = play(11, 1, SKILLS[2]).out;
    const b = play(11, 1, SKILLS[2]).out;
    expect(a).toEqual(b);
    expect(play(12, 1, SKILLS[2]).out).not.toEqual(a);
  });

  it("không bấm gì thì hết tim và kết thúc trong thời gian hữu hạn", () => {
    for (const tier of [0, 1, 2]) {
      const g = create(testEnv(3, tier)) as DodgeGame;
      const secs = runMini(g, () => {}, 300);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(40);
      const out = g.outcome();
      expect(out.success).toBe(false);
      expect(g.hearts).toBe(0);
      expect(out.events).toEqual([{ type: "dodge_wave", n: g.cleared }]);
    }
  });

  it("bot né tốt vượt đủ 8 đợt ở Dễ và hơn hẳn bot mới chơi", () => {
    const good = [1, 2, 3, 4, 5, 6].map((s) => play(s, 0, SKILLS[3]));
    const bad = [1, 2, 3, 4, 5, 6].map((s) => play(s, 0, SKILLS[0]));
    expect(good.every((r) => r.out.success && r.g.cleared === WAVES)).toBe(true);
    expect(median(good.map((r) => r.out.score))).toBeGreaterThan(median(bad.map((r) => r.out.score)) * 2);
    // tám đợt + nghỉ giữa đợt ≈ 90 giây
    for (const r of good) {
      expect(r.secs).toBeGreaterThan(WAVES * WAVE_T);
      expect(r.secs).toBeLessThan(WAVES * (WAVE_T + 1.6) + 4);
    }
  });

  it("lướt có nhịp bất tử và thời gian hồi", () => {
    const g = new DodgeGame(testEnv(5, 0));
    const x0 = g.px;
    let pressed = 0;
    runMini(g, (gg, inp, t) => {
      inp.moveX = 1;
      inp.actionP = true;
      if (gg.dashInv > 0 && t < 0.05) pressed++;
    }, 1);
    expect(pressed).toBeGreaterThan(0);
    // 1 giây giữ Space: chỉ lướt được một lần vì hồi 1,1 giây
    const walked = SPEEDS.walk * 1;
    const dashed = (SPEEDS.dash - SPEEDS.walk) * SPEEDS.dashTime;
    expect(g.px - x0).toBeGreaterThan(walked + dashed * 0.8);
    expect(g.px - x0).toBeLessThan(walked + dashed * 1.3);
    expect(g.dashCd).toBeGreaterThan(0);
  });

  it("trúng đòn mất một tim rồi bất tử khoảng một giây", () => {
    const g = new DodgeGame(testEnv(5, 0));
    runMini(g, () => {}, 2);
    // đặt một viên đạn ngay trên người
    g.bullets.push({ x: g.px, y: g.py, vx: 0, vy: 0, r: 9, near: false, scored: false, life: 5, hue: 0 });
    g.bullets.push({ x: g.px, y: g.py, vx: 0, vy: 0, r: 9, near: false, scored: false, life: 5, hue: 0 });
    const before = g.hearts;
    runMini(g, () => {}, 0.1);
    expect(g.hearts).toBe(before - 1);
    expect(g.inv).toBeGreaterThan(0.8);
  });

  it("đạn sượt qua người tính Né Hoàn Hảo đúng một lần", () => {
    const g = new DodgeGame(testEnv(5, 0));
    runMini(g, () => {}, 0.2);
    const y = g.py;
    // bay ngang cách người 30 đơn vị: không trúng (bán kính trúng ~19) nhưng trong tầm sượt (~38)
    g.bullets.push({ x: g.px - 120, y: y - 30, vx: 400, vy: 0, r: 9, near: false, scored: false, life: 5, hue: 0 });
    const hearts = g.hearts;
    runMini(g, () => {}, 0.8);
    expect(g.hearts).toBe(hearts);
    expect(g.perfects).toBe(1);
    // bay xa hẳn thì không tính
    g.bullets.push({ x: g.px - 120, y: g.py - 80, vx: 400, vy: 0, r: 9, near: false, scored: false, life: 5, hue: 0 });
    runMini(g, () => {}, 0.6);
    expect(g.perfects).toBe(1);
  });

  it("threat() báo trước đúng chỗ sẽ trúng đòn", () => {
    const g = new DodgeGame(testEnv(5, 0));
    g.bullets.push({ x: 0, y: -100, vx: 0, vy: 200, r: 9, near: false, scored: false, life: 5, hue: 0 });
    expect(g.threat(0, 0, 0)).toBe(false);
    expect(g.threat(0, 0, 0.5)).toBe(true);
    expect(g.threat(60, 0, 0.5)).toBe(false);
  });

  it("không có loot, stats 3–5 dòng", () => {
    const { out, g } = play(21, 1, SKILLS[2]);
    expect(out.loot).toBeUndefined();
    expect(out.gold).toBeUndefined();
    expect(out.stats.length).toBeGreaterThanOrEqual(3);
    expect(out.stats.length).toBeLessThanOrEqual(5);
    expect(out.events).toEqual([{ type: "dodge_wave", n: g.cleared }]);
    expect(out.success).toBe(g.cleared >= WAVES);
  });

  it("render không ném lỗi ở mọi đợt", () => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
    try {
      const ctx = fakeCtx();
      for (const [tier, skill] of [[0, 4], [2, 1]] as const) {
        const g = new DodgeGame(testEnv(31, tier));
        const drive = dodger(SKILLS[skill], 31);
        let next = 0;
        runMini(g, (gg, inp, t, dt) => {
          drive(gg, inp, t, dt);
          if (t >= next) {
            next += 0.41;
            expect(() => gg.render(ctx, VIEW, t)).not.toThrow();
          }
        }, 300);
        expect(() => g.render(ctx, VIEW, 99)).not.toThrow();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Đấu Trường Né Tránh: cân bằng điểm bằng bot", () => {
  it("năm mức tay nghề cho điểm tăng dần ở cả ba độ khó", () => {
    const rows: string[] = [];
    for (const tier of [0, 1, 2]) {
      const meds: number[] = [];
      for (const sk of SKILLS) {
        const scores: number[] = [];
        const waves: number[] = [];
        let ok = 0;
        for (let seed = 1; seed <= 12; seed++) {
          const { out, g } = play(seed * 31 + tier, tier, sk);
          scores.push(out.score);
          waves.push(g.cleared);
          if (out.success) ok++;
        }
        scores.sort((a, b) => a - b);
        meds.push(median(scores));
        rows.push(`tier ${tier} ${sk.name.padEnd(12)} min ${String(scores[0]).padStart(5)} med ${String(median(scores)).padStart(5)} max ${String(scores[scores.length - 1]).padStart(5)} đợt(med) ${median(waves)} success ${ok}/12`);
      }
      for (let i = 1; i < 4; i++) expect(meds[i]).toBeGreaterThan(meds[i - 1]);
      expect(meds[4]).toBeGreaterThan(meds[3] * 0.85);
    }
    console.log(rows.join("\n"));
  });
});
