import { describe, expect, it } from "vitest";
import { Rng } from "../core/rng";
import { MINI_DEFS, rankOf } from "../meta/minigames";
import { SlimeGame } from "./slime";
import { runMini, testEnv } from "./testkit";

const KEYS = ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyX", "KeyC"];

/** Bot đập slime: `react` giây phản xạ, `acc` tỉ lệ bấm đúng ô, `cps` số lần bấm mỗi giây. */
function bot(tier: number, seed: number, react: number, acc: number, cps: number) {
  const g = new SlimeGame(testEnv(seed, tier));
  const r = new Rng(seed * 7 + 1);
  let cd = 0;
  const seen = new Map<number, number>();
  const secs = runMini(g, (game, inp, t, dt) => {
    cd -= dt;
    const tg = game.targets();
    for (const i of tg) if (!seen.has(i)) seen.set(i, t);
    for (const k of [...seen.keys()]) if (!tg.includes(k)) seen.delete(k);
    if (cd > 0) return;
    const ready = tg.filter((i) => t - (seen.get(i) ?? t) >= react);
    if (!ready.length) return;
    cd = 1 / cps;
    inp.pressed = [KEYS[r.next() > acc ? r.int(0, 8) : ready[0]]];
  }, 400);
  return { g, out: g.outcome(), secs };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

describe("Đập Slime", () => {
  it("một lượt luôn kết thúc, kể cả khi người chơi không làm gì", () => {
    const g = new SlimeGame(testEnv(3, 0));
    const secs = runMini(g, () => {}, 400);
    expect(g.done).toBe(true);
    expect(secs).toBeLessThan(200);
    const out = g.outcome();
    expect(out.score).toBe(0);
    expect(out.success).toBe(false);
    expect(Object.keys(out.loot ?? {})).toHaveLength(0);
  });

  it("chơi tốt thì có điểm cao và báo đúng số slime đã đập cho Bảng Phiêu Lưu", () => {
    const { g, out } = bot(0, 5, 0.25, 0.97, 5);
    expect(g.done).toBe(true);
    expect(out.score).toBeGreaterThan(MINI_DEFS.slime.ranks[0][1]);
    const ev = out.events?.find((e) => e.type === "slime");
    expect(ev?.n ?? 0).toBeGreaterThan(20);
    expect(out.stats.length).toBeGreaterThan(1);
  });

  it("cùng hạt giống và cùng thao tác cho cùng kết quả; gọi outcome nhiều lần không đổi", () => {
    const a = bot(1, 9, 0.3, 0.95, 4);
    const b = bot(1, 9, 0.3, 0.95, 4);
    expect(a.out.score).toBe(b.out.score);
    expect(JSON.stringify(a.g.outcome())).toBe(JSON.stringify(a.out));
  });

  it("điểm phản ánh kỹ năng: người mới chưa tới Vàng, người chơi giỏi đạt Vàng trở lên ở mọi độ khó", () => {
    for (let tier = 0; tier < 3; tier++) {
      const novice = median([1, 2, 3, 4, 5].map((s) => bot(tier, s, 0.55, 0.8, 2.2).out.score));
      const great = median([1, 2, 3, 4, 5].map((s) => bot(tier, s, 0.25, 0.97, 5).out.score));
      expect(great).toBeGreaterThan(novice);
      expect(rankOf("slime", tier, novice)).toBeLessThan(3);
      expect(rankOf("slime", tier, novice)).toBeGreaterThanOrEqual(1);
      expect(rankOf("slime", tier, great)).toBeGreaterThanOrEqual(3);
    }
  });

  it("bấm bừa bị phạt: bấm liên tục mọi ô không thể đạt hạng cao", () => {
    const g = new SlimeGame(testEnv(4, 0));
    let i = 0;
    runMini(g, (_g, inp) => {
      inp.pressed = [KEYS[i++ % 9]];
    }, 400);
    expect(rankOf("slime", 0, g.outcome().score)).toBeLessThan(3);
  });
});
