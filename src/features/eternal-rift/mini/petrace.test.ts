import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Rng } from "../core/rng";
import { PET_BY_ID, PET_IDS, TRACKS } from "../meta/pets";
import type { Ctx } from "../render/draw";
import { create, crabLane, PetRaceGame, pickLane, waveStateAt } from "./petrace";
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
  /** Khoảng cách (đơn vị đường) bắt đầu để ý chướng ngại, độ trễ phản xạ, tỉ lệ không để ý. */
  see: number;
  react: number;
  missP: number;
  /** Thời gian tối thiểu giữa hai lần bấm đổi làn. */
  pressGap: number;
  /** Ngưỡng thể lực bắt đầu / dừng nước rút (dừng < 0 = giữ tới khi thở dốc). */
  sprintOn: number;
  sprintOff: number;
  padP: number;
  /** Tuyệt chiêu: bấm ngẫu nhiên hay đúng lúc. */
  skill: "random" | "smart";
  skillEvery: number;
  waveP: number;
  /** Biết dồn thể lực cho đoạn cuối và không phí sức khi đang bị cản. */
  endgame: boolean;
}

const SKILLS: Skill[] = [
  { name: "mới chơi", see: 62, react: 0.45, missP: 0.3, pressGap: 0.32, sprintOn: 85, sprintOff: -1, padP: 0.15, skill: "random", skillEvery: 30, waveP: 0.35, endgame: false },
  { name: "bình thường", see: 85, react: 0.32, missP: 0.13, pressGap: 0.24, sprintOn: 65, sprintOff: 14, padP: 0.4, skill: "random", skillEvery: 14, waveP: 0.7, endgame: false },
  { name: "khá", see: 110, react: 0.22, missP: 0.05, pressGap: 0.17, sprintOn: 55, sprintOff: 9, padP: 0.7, skill: "smart", skillEvery: 0, waveP: 0.9, endgame: false },
  { name: "giỏi", see: 135, react: 0.15, missP: 0.015, pressGap: 0.12, sprintOn: 70, sprintOff: 5, padP: 0.9, skill: "smart", skillEvery: 0, waveP: 1, endgame: true },
  { name: "hoàn hảo", see: 170, react: 0, missP: 0, pressGap: 0.08, sprintOn: 90, sprintOff: 2, padP: 1, skill: "smart", skillEvery: 0, waveP: 1, endgame: true },
];

/** Bot có độ trễ phản xạ và tỉ lệ sai giống người chơi ở mức tay nghề `sk`. */
function bot(sk: Skill, seed: number) {
  const r = new Rng(seed * 6007 + 31);
  let rowSeen = -1;
  let decideAt = -1;
  let decideRow = -1;
  let target = -1;
  let targetRow = -1;
  let lastPress = -9;
  let sprint = false;
  let nextSkill = sk.skill === "random" ? r.range(4, sk.skillEvery) : 0;
  let waveIdx = -1;
  let wantPad = false;
  let recheck = 0;
  return (g: PetRaceGame, inp: MiniInput, t: number) => {
    const p = g.player;
    inp.action = false;
    if (p.finished) return;
    const row = g.rowAhead(p);
    // để ý thấy hàng chướng ngại rồi mới quyết định sau một nhịp phản xạ
    if (row && row.i !== rowSeen && row.x - p.x < sk.see) {
      rowSeen = row.i;
      if (!r.chance(sk.missP)) {
        decideAt = t + sk.react * r.range(0.7, 1.3);
        decideRow = row.i;
      }
    }
    if (row && decideRow === row.i && t >= decideAt) {
      decideRow = -1;
      wantPad = r.chance(sk.padP);
      target = pickLane(g.rowInfo(row, p), p.lane, wantPad);
      targetRow = row.i;
      recheck = t + Math.max(0.05, sk.react);
    }
    // tiếp tục quan sát (cua đổi hướng) theo nhịp phản xạ
    if (row && targetRow === row.i && t >= recheck) {
      recheck = t + Math.max(0.05, sk.react);
      target = pickLane(g.rowInfo(row, p), p.lane, wantPad);
    }
    if (!row || (targetRow >= 0 && row.i !== targetRow)) {
      target = -1;
      targetRow = -1;
    }
    // sóng tràn làn ngoài
    if (g.kind === "beach" && g.waveState() !== "calm") {
      const idx = Math.floor(g.t / 7);
      if (idx !== waveIdx) {
        waveIdx = idx;
        if (p.lane === 2 && r.chance(sk.waveP)) {
          target = 1;
          targetRow = row ? row.i : -1;
        }
      }
    }
    if (target >= 0 && target !== p.lane && t - lastPress >= sk.pressGap) {
      const step = p.lane + Math.sign(target - p.lane);
      const d = row ? row.x - p.x : 1e9;
      // người chơi khá trở lên chờ qua vũng bùn rồi mới sang làn
      const wait = sk.missP < 0.1 && d > 40 && g.slowAt(p.x + 6, step) && !g.slowAt(p.x + 6, p.lane);
      if (!wait) {
        if (target < p.lane) inp.upKeyP = true;
        else inp.downKeyP = true;
        lastPress = t;
      }
    }
    // nước rút
    const left = g.L - p.x;
    const canFinish = sk.endgame && left < (p.stamina / p.p.drain) * p.p.vmax * 1.4;
    if (p.exhausted > 0) sprint = false;
    else if (canFinish) sprint = p.stamina > 0.5;
    else if (!sprint && p.stamina >= sk.sprintOn) sprint = true;
    else if (sprint && p.stamina <= sk.sprintOff) sprint = false;
    let hold = sprint;
    if (sk.endgame && !canFinish && (p.slowed || p.stun > 0)) hold = false;
    if (sk.skill === "smart" && p.id === "cloud" && p.skillT > 0) hold = true;
    inp.action = hold;
    // tuyệt chiêu
    if (p.cd <= 0 && p.x > 60) {
      if (sk.skill === "random") {
        if (t >= nextSkill) {
          inp.altP = true;
          nextSkill = t + r.range(sk.skillEvery * 0.6, sk.skillEvery * 1.4);
        }
      } else {
        const d = row ? row.x - p.x : 1e9;
        const hasOb = !!row && row.obs.some((o) => o.kind !== "pad" && !o.gone);
        let use = false;
        if (p.id === "honey" || p.id === "cloud") use = hasOb && d < 45;
        else if (p.id === "ember") use = !p.slowed && p.stun <= 0 && p.exhausted <= 0;
        else if (p.id === "moss") use = true;
        else if (p.id === "star") use = p.stamina < 35 && p.exhausted <= 0;
        else use = hasOb && d < 110 && d > 20;
        if (use) inp.altP = true;
      }
    }
  };
}

function play(sk: Skill, seed: number, tier: number, options: MiniOptions = {}) {
  const g = new PetRaceGame(testEnv(seed, tier, { pet: "honey", ...options }));
  const secs = runMini(g, bot(sk, seed), 200);
  return { g, secs, out: g.outcome() };
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** Chạy tới khi `until` đúng (hoặc hết `max` giây). */
function runUntil(g: PetRaceGame, until: () => boolean, drive: (inp: MiniInput, t: number) => void = () => {}, max = 130) {
  const inp = emptyMiniInput();
  let t = 0;
  while (!g.done && !until() && t < max) {
    clearEdges(inp);
    inp.action = false;
    drive(inp, t);
    g.update(1 / 60, inp);
    t += 1 / 60;
  }
  return t;
}

/* ---------------------------------- test ---------------------------------- */

describe("mini/petrace", () => {
  beforeAll(() => {
    // drawGlow/paintMoon cần document.createElement("canvas")
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
  });
  afterAll(() => vi.unstubAllGlobals());

  it("cùng seed + cùng input cho cùng kết quả", () => {
    for (let tier = 0; tier < 3; tier++) {
      const a = play(SKILLS[1], 11, tier);
      const b = play(SKILLS[1], 11, tier);
      expect(a.out).toEqual(b.out);
      expect(a.secs).toBe(b.secs);
      expect(a.g.racers.map((r) => [r.id, r.x, r.place])).toEqual(b.g.racers.map((r) => [r.id, r.x, r.place]));
    }
    expect(play(SKILLS[1], 3, 0).out.detail).not.toEqual(play(SKILLS[1], 4, 0).out.detail);
  });

  it("không bấm gì thú vẫn tự chạy về đích và trò chơi tự kết thúc", () => {
    for (let tier = 0; tier < 3; tier++) {
      for (const pet of ["honey", "moss", "ember"]) {
        for (let seed = 1; seed <= 4; seed++) {
          const g = new PetRaceGame(testEnv(seed, tier, { pet }));
          const secs = runMini(g, () => {}, 300);
          expect(g.done).toBe(true);
          expect(secs).toBeLessThan(118);
          expect(g.player.finished).toBe(true);
          expect(g.timedOut).toBe(false);
          const o = g.outcome();
          expect(Number(o.detail?.place)).toBeGreaterThanOrEqual(3);
          expect(o.score).toBeLessThan(700);
        }
      }
    }
  });

  it("phá rối tối đa (đổi làn loạn, giữ nước rút tới kiệt sức) cũng kết thúc trước giới hạn 120 giây", () => {
    for (let tier = 0; tier < 3; tier++) {
      const g = new PetRaceGame(testEnv(9, tier, { pet: "moss" }));
      const secs = runMini(g, (_g, inp, t) => {
        inp.action = true;
        const k = Math.floor(t * 6) % 4;
        inp.upKeyP = k === 0;
        inp.downKeyP = k === 2;
        inp.altP = k === 1;
      }, 300);
      expect(g.done).toBe(true);
      expect(secs).toBeLessThan(123);
    }
  });

  it("hết 120 giây thì chốt kết quả: không lên bục, không thưởng thời gian", () => {
    const g = new PetRaceGame(testEnv(2, 2, { pet: "honey" }));
    runUntil(g, () => g.t > 5);
    g.t = 119.95;
    const secs = runUntil(g, () => false);
    expect(g.done).toBe(true);
    expect(secs).toBeLessThan(4);
    expect(g.timedOut).toBe(true);
    const o = g.outcome();
    expect(o.success).toBe(false);
    expect(o.events).toEqual([{ type: "race", n: 1 }]);
    expect(Number(o.detail?.time)).toBeGreaterThanOrEqual(119.9);
    expect(() => g.render(fakeCtx(), VIEWS[0], 1)).not.toThrow();
  });

  it("bot chơi tốt lên bục và hơn hẳn bot chơi kém ở cả ba đường đua", () => {
    for (let tier = 0; tier < 3; tier++) {
      const good: number[] = [];
      const bad: number[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        // thú mạnh: chơi giỏi phải luôn lên bục
        const a = play(SKILLS[3], seed, tier, { pet: "drake" });
        expect(a.out.success, `tier ${tier} seed ${seed}`).toBe(true);
        good.push(a.out.score);
        bad.push(play(SKILLS[0], seed, tier, { pet: "drake" }).out.score);
      }
      expect(median(good) - median(bad), `tier ${tier}`).toBeGreaterThanOrEqual(600);
      expect(Math.min(...good)).toBeGreaterThan(median(bad));
    }
  });

  it("điểm theo tay nghề nằm đúng dải với thú yếu (honey) và thú mạnh (drake)", () => {
    // [tier][mức] = [min, max] của trung vị qua 12 seed
    const bands: Record<string, [number, number][][]> = {
      honey: [
        [[550, 1250], [1500, 1850], [1650, 1930], [1780, 2010], [1800, 2040]],
        [[220, 600], [950, 1550], [1150, 1750], [1300, 1850], [1400, 1900]],
        [[220, 620], [750, 1350], [1000, 1650], [1050, 1750], [1200, 1850]],
      ],
      drake: [
        [[700, 1500], [1600, 1950], [1750, 2040], [1850, 2040], [1880, 2040]],
        [[250, 750], [1300, 1850], [1600, 2000], [1700, 2000], [1720, 2020]],
        [[280, 800], [1100, 1800], [1450, 2000], [1650, 2040], [1750, 2040]],
      ],
    };
    for (const pet of ["honey", "drake"]) {
      for (let tier = 0; tier < 3; tier++) {
        const meds = SKILLS.map((sk) => {
          const sc: number[] = [];
          for (let seed = 1; seed <= 12; seed++) sc.push(play(sk, seed, tier, { pet }).out.score);
          return median(sc);
        });
        meds.forEach((m, i) => {
          const [lo, hi] = bands[pet][tier][i];
          expect(m, `${pet} tier ${tier} ${SKILLS[i].name}: ${meds.join("/")}`).toBeGreaterThanOrEqual(lo);
          expect(m, `${pet} tier ${tier} ${SKILLS[i].name}: ${meds.join("/")}`).toBeLessThanOrEqual(hi);
        });
        // tay nghề cao hơn thì trung vị không được tụt rõ rệt
        expect(meds[1]).toBeGreaterThan(meds[0] + 300);
        expect(meds[3]).toBeGreaterThanOrEqual(meds[1]);
      }
    }
  });

  it("chỉ số có ý nghĩa nhưng thú yếu nhất vẫn thắng được ở Dễ nếu chơi tốt", () => {
    let wins = 0;
    const honey: number[] = [];
    const drake: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const h = play(SKILLS[3], seed, 0, { pet: "honey" });
      if (h.out.detail?.place === 1) wins += 1;
      honey.push(Number(h.out.detail?.time));
      drake.push(Number(play(SKILLS[3], seed, 0, { pet: "drake" }).out.detail?.time));
    }
    expect(wins).toBeGreaterThanOrEqual(9);
    expect(median(honey) - median(drake)).toBeGreaterThan(2);
    // thú lên cấp / thân thiết chạy khoẻ hơn
    const base = new PetRaceGame(testEnv(1, 0, { pet: "honey" })).player.p;
    const strong = new PetRaceGame(testEnv(1, 0, { pet: "honey", petLv: 10, petBond: 100, petEvolved: true })).player.p;
    expect(strong.vmax).toBeGreaterThan(base.vmax);
    expect(strong.regen).toBeGreaterThan(base.regen);
    expect(strong.cooldown).toBeLessThan(base.cooldown);
  });

  it("outcome đúng hợp đồng: detail, events, stats, không có loot", () => {
    let sawWin = false;
    let sawLoss = false;
    for (let tier = 0; tier < 3; tier++) {
      for (const sk of [SKILLS[0], SKILLS[2], SKILLS[4]]) {
        for (let seed = 1; seed <= 5; seed++) {
          const { out, g } = play(sk, seed, tier, { pet: seed % 2 ? "honey" : "star" });
          const place = Number(out.detail?.place);
          expect([1, 2, 3, 4]).toContain(place);
          expect(out.detail?.track).toBe(TRACKS[tier].id);
          const time = Number(out.detail?.time);
          expect(time).toBeGreaterThan(30);
          expect(time).toBeLessThanOrEqual(120);
          expect(Math.abs(time * 10 - Math.round(time * 10))).toBeLessThan(1e-6);
          expect(out.success).toBe(place <= 3);
          expect(out.events?.[0]).toEqual({ type: "race", n: 1 });
          expect(out.events).toEqual(place === 1 ? [{ type: "race", n: 1 }, { type: "race_win", n: 1 }] : [{ type: "race", n: 1 }]);
          expect(Number.isInteger(out.score)).toBe(true);
          expect(out.score).toBeGreaterThanOrEqual(160);
          expect(out.score).toBeLessThanOrEqual(2040);
          expect(out.stats.length).toBeGreaterThanOrEqual(3);
          expect(out.stats.length).toBeLessThanOrEqual(5);
          for (const s of out.stats) expect(s.label.length * s.value.length).toBeGreaterThan(0);
          expect(out.loot).toBeUndefined();
          expect(out.gold).toBeUndefined();
          expect(g.place).toBe(place);
          if (place === 1) sawWin = true;
          if (place === 4) sawLoss = true;
        }
      }
    }
    expect(sawWin && sawLoss).toBe(true);
  });

  it("finishEarly chốt ngay và tính là bỏ cuộc (không lên bục, không ghi kỷ lục thắng)", () => {
    const g = new PetRaceGame(testEnv(5, 0, { pet: "drake" }));
    const drive = bot(SKILLS[4], 5);
    runUntil(g, () => g.t > 20, (inp, t) => drive(g, inp, t));
    expect(g.done).toBe(false);
    expect(g.rankOf(g.player)).toBe(1);
    g.finishEarly();
    expect(g.done).toBe(true);
    const o = g.outcome();
    expect(o.success).toBe(false);
    expect(o.detail).toMatchObject({ place: 4, track: "forest" });
    expect(Number(o.detail?.time)).toBeCloseTo(20, 0);
    expect(o.events).toEqual([{ type: "race", n: 1 }]);
    // gọi lại hoặc update tiếp không đổi kết quả
    g.finishEarly();
    g.update(1 / 60, emptyMiniInput());
    expect(g.outcome()).toEqual(o);
    expect(() => g.render(fakeCtx(), VIEWS[0], 3)).not.toThrow();

    // đã về đích rồi mới thoát thì giữ nguyên thành tích
    const f = new PetRaceGame(testEnv(5, 0, { pet: "drake" }));
    const d2 = bot(SKILLS[4], 5);
    runUntil(f, () => f.player.finished, (inp, t) => d2(f, inp, t));
    f.update(1 / 60, emptyMiniInput());
    f.finishEarly();
    expect(f.done).toBe(true);
    expect(f.outcome().success).toBe(true);
    expect(f.outcome().detail?.place).toBe(1);
  });

  it("ba đường đua khác nhau về bố cục và luôn chừa ít nhất một làn đi được", () => {
    const count = (g: PetRaceGame, kind: string) => g.obs.filter((o) => o.kind === kind).length;
    const pads: number[][] = [[], [], []];
    for (let seed = 1; seed <= 12; seed++) {
      for (let tier = 0; tier < 3; tier++) {
        const g = new PetRaceGame(testEnv(seed, tier, { pet: PET_IDS[seed % 6] }));
        expect(g.L).toBe(TRACKS[tier].length);
        expect(g.kind).toBe(TRACKS[tier].id);
        expect(g.rows.length).toBeGreaterThan(20);
        pads[tier].push(count(g, "pad"));
        let prev = 0;
        for (const row of g.rows) {
          // hàng cách nhau đủ xa để kịp đổi làn, không đặt sát vạch xuất phát / vạch đích
          expect(row.x).toBeGreaterThan(prev + 90);
          expect(row.x).toBeGreaterThanOrEqual(430);
          expect(row.x).toBeLessThan(g.L - 300);
          prev = row.x;
          const solid = new Set(row.obs.filter((o) => !["pad", "mud", "crab"].includes(o.kind)).map((o) => o.lane));
          const wall = g.wallAt(row.x);
          if (wall >= 0) solid.add(wall);
          const crab = row.obs.some((o) => o.kind === "crab");
          expect(solid.size + (crab ? 1 : 0), `seed ${seed} tier ${tier} row ${row.i}`).toBeLessThanOrEqual(2);
          for (const o of row.obs) expect([0, 1, 2]).toContain(o.lane);
        }
        if (tier === 0) {
          expect(count(g, "log")).toBeGreaterThan(5);
          expect(count(g, "mud")).toBeGreaterThan(3);
          expect(count(g, "rock") + count(g, "wall") + count(g, "crab")).toBe(0);
        } else if (tier === 1) {
          expect(count(g, "rock")).toBeGreaterThan(8);
          expect(count(g, "wall")).toBeGreaterThanOrEqual(2);
          expect(count(g, "crystal")).toBeGreaterThan(3);
          expect(count(g, "log") + count(g, "mud") + count(g, "crab")).toBe(0);
          // vách chỉ lấn làn ngoài, không bao giờ lấn làn giữa
          for (const w of g.obs.filter((o) => o.kind === "wall")) expect([0, 2]).toContain(w.lane);
        } else {
          expect(count(g, "crab")).toBeGreaterThan(5);
          expect(count(g, "castle")).toBeGreaterThan(5);
          expect(count(g, "log") + count(g, "rock") + count(g, "wall")).toBe(0);
        }
      }
    }
    // rừng nhiều ô tăng tốc, hẻm pha lê ít
    expect(median(pads[0])).toBeGreaterThan(median(pads[1]) + 3);
    // sóng bãi trăng theo nhịp: lặng → báo trước → tràn
    expect(waveStateAt(1)).toBe("calm");
    expect(waveStateAt(4)).toBe("warn");
    expect(waveStateAt(6)).toBe("on");
    expect(waveStateAt(8)).toBe("calm");
    // cua chỉ chắn một làn ở mỗi thời điểm
    const beach = new PetRaceGame(testEnv(3, 2, {}));
    const crab = beach.obs.find((o) => o.kind === "crab");
    expect(crab).toBeDefined();
    if (crab) {
      for (let t = 0; t < 12; t += 0.13) {
        const l = crabLane(crab, t);
        expect(l).toBeGreaterThanOrEqual(0);
        expect(l).toBeLessThanOrEqual(2);
        expect([0, 1, 2].filter((k) => Math.abs(k - l) < 0.5).length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("đối thủ là ba loài khác với thú của người chơi; thú không hợp lệ thì dùng honey", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const pet = PET_IDS[seed % 6];
      const g = new PetRaceGame(testEnv(seed, 0, { pet }));
      expect(g.player.id).toBe(pet);
      expect(g.racers.length).toBe(4);
      expect(new Set(g.racers.map((r) => r.id)).size).toBe(4);
      expect(g.racers.filter((r) => r.isPlayer).length).toBe(1);
    }
    for (const opts of [{}, { pet: "khong_co" }, { pet: 3 }] as MiniOptions[]) {
      expect(new PetRaceGame(testEnv(1, 0, opts)).player.id).toBe("honey");
    }
    // NPC cũng dùng tuyệt chiêu và có va chạm
    const g = new PetRaceGame(testEnv(4, 1, { pet: "honey" }));
    runMini(g, bot(SKILLS[2], 4), 200);
    const npcs = g.racers.filter((r) => !r.isPlayer);
    expect(npcs.reduce((n, r) => n + r.skills, 0)).toBeGreaterThan(2);
    expect(npcs.every((r) => r.x > g.L * 0.8)).toBe(true);
  });

  it("đổi làn trong phạm vi ba làn; nước rút tốn thể lực và cạn thì thở dốc", () => {
    const g = new PetRaceGame(testEnv(1, 0, { pet: "ember" }));
    const inp = emptyMiniInput();
    const press = (up: boolean) => {
      clearEdges(inp);
      inp.upKeyP = up;
      inp.downKeyP = !up;
      g.update(1 / 60, inp);
      inp.upKeyP = false;
      inp.downKeyP = false;
    };
    expect(g.player.lane).toBe(1);
    press(true);
    expect(g.player.lane).toBe(0);
    press(true);
    expect(g.player.lane).toBe(0);
    press(false);
    press(false);
    press(false);
    expect(g.player.lane).toBe(2);
    for (let i = 0; i < 40; i++) g.update(1 / 60, emptyMiniInput());
    expect(g.player.laneY).toBe(2);

    const s = new PetRaceGame(testEnv(1, 0, { pet: "ember" }));
    let top = 0;
    let sawSprint = false;
    runUntil(s, () => s.player.exhausted > 0, (i2) => {
      i2.action = true;
      top = Math.max(top, s.player.v);
      sawSprint = sawSprint || s.player.sprinting;
    }, 30);
    expect(sawSprint).toBe(true);
    expect(top).toBeGreaterThan(s.player.p.vmax * 1.2);
    expect(s.player.exhausted).toBeGreaterThan(0);
    expect(s.player.stamina).toBe(0);
    // thở dốc: chậm hơn chạy thường dù vẫn giữ Space
    runUntil(s, () => s.player.exhausted < 1, (i2) => {
      i2.action = true;
    }, 30);
    expect(s.player.sprinting).toBe(false);
    expect(s.player.v).toBeLessThan(s.player.p.vmax * 0.85);
    // nhả ra thì hồi lại
    runUntil(s, () => s.player.stamina > 40, () => {}, 30);
    expect(s.player.stamina).toBeGreaterThan(40);
  });

  it("tuyệt chiêu của từng loài hoạt động đúng mô tả và có hồi chiêu", () => {
    const ready = (pet: string, tier = 0, seed = 2) => {
      const g = new PetRaceGame(testEnv(seed, tier, { pet }));
      runUntil(g, () => g.player.cd <= 0);
      return g;
    };
    // còn hồi chiêu thì không dùng được
    const early = new PetRaceGame(testEnv(2, 0, { pet: "ember" }));
    expect(early.useSkill(early.player)).toBe(false);

    // honey + cloud: vượt mọi chướng ngại trong lúc chiêu chạy
    for (const pet of ["honey", "cloud"]) {
      const g = ready(pet);
      let clean = true;
      for (let k = 0; k < 4; k++) {
        runUntil(g, () => g.player.cd <= 0 && (g.rowAhead(g.player)?.x ?? 1e9) - g.player.x < 20);
        if (g.done) break;
        const before = g.player.hits;
        expect(g.useSkill(g.player)).toBe(true);
        expect(g.player.skillT).toBeCloseTo(pet === "honey" ? 2 : 2.5, 5);
        const st = g.player.stamina;
        runUntil(g, () => g.player.skillT <= 0.05, (inp) => {
          inp.action = pet === "cloud";
        });
        if (g.player.hits !== before) clean = false;
        // Bước Mây: nước rút không tốn thể lực
        if (pet === "cloud") expect(g.player.stamina).toBeGreaterThanOrEqual(st - 0.01);
      }
      expect(clean, pet).toBe(true);
      expect(g.player.skills).toBeGreaterThanOrEqual(2);
    }

    // ember: bứt tốc mạnh
    const e = ready("ember");
    expect(e.useSkill(e.player)).toBe(true);
    expect(e.player.cd).toBeCloseTo(e.player.p.cooldown, 5);
    let top = 0;
    runUntil(e, () => e.player.skillT <= 0, () => {
      top = Math.max(top, e.player.v);
    });
    expect(top).toBeGreaterThan(e.player.p.vmax * 1.3);

    // star: hồi ngay 60% thể lực, kể cả đang thở dốc
    const s = ready("star");
    runUntil(s, () => s.player.exhausted > 0, (inp) => {
      inp.action = true;
    });
    expect(s.player.stamina).toBe(0);
    expect(s.useSkill(s.player)).toBe(true);
    expect(s.player.stamina).toBe(60);
    expect(s.player.exhausted).toBe(0);

    // moss: đỡ đúng hai lần va rồi hết
    const m = ready("moss", 1, 3);
    expect(m.useSkill(m.player)).toBe(true);
    expect(m.player.shell).toBe(2);
    let absorbed = 0;
    for (let k = 0; k < 30 && absorbed < 2 && !m.done; k++) {
      const sh = m.player.shell;
      runUntil(m, () => m.player.shell !== sh || m.player.hits > 0);
      if (m.player.hits > 0) break;
      if (m.player.shell < sh) absorbed += sh - m.player.shell;
      if (m.player.shell === 0 && absorbed < 2) {
        // khiên hết giờ trước khi kịp va: bật lại khi hồi xong
        runUntil(m, () => m.player.cd <= 0 || m.player.hits > 0);
        if (m.player.hits > 0) break;
        m.useSkill(m.player);
        absorbed = 0;
      }
    }
    expect(absorbed).toBe(2);
    expect(m.player.hits).toBe(0);
    expect(m.player.shell).toBe(0);

    // drake: thổi bay chướng ngại phía trước (không thổi ô tăng tốc)
    const d = ready("drake");
    runUntil(d, () => d.player.cd <= 0 && (d.rowAhead(d.player)?.obs.some((o) => o.kind === "log") ?? false) && (d.rowAhead(d.player)?.x ?? 1e9) - d.player.x < 90);
    const row = d.rowAhead(d.player);
    expect(row).not.toBeNull();
    expect(d.useSkill(d.player)).toBe(true);
    for (const o of row?.obs ?? []) expect(o.gone).toBe(o.kind !== "pad");
    expect(d.obs.filter((o) => o.kind === "pad").every((o) => !o.gone)).toBe(true);
    const hits = d.player.hits;
    runUntil(d, () => d.player.x > (row?.x ?? 0) + 10);
    expect(d.player.hits).toBe(hits);
    // mọi loài đều có tên chiêu để hiện trên HUD
    for (const id of PET_IDS) expect(PET_BY_ID[id].skillName.length).toBeGreaterThan(0);
  });

  it("va chướng ngại làm khựng lại, ô tăng tốc cho cú bứt và cộng điểm", () => {
    const g = new PetRaceGame(testEnv(6, 0, { pet: "honey" }));
    // lái thẳng vào khúc gỗ đầu tiên
    const log = g.obs.find((o) => o.kind === "log");
    expect(log).toBeDefined();
    if (!log) return;
    let vBefore = 0;
    runUntil(g, () => g.player.hits > 0 || g.player.x > log.x + 30, (inp) => {
      if (g.player.x > log.x - 120) {
        if (g.player.lane > log.lane) inp.upKeyP = true;
        else if (g.player.lane < log.lane) inp.downKeyP = true;
      } else {
        // né mọi thứ trước đó
        const row = g.rowAhead(g.player);
        if (row && row.x < log.x) {
          const to = pickLane(g.rowInfo(row, g.player), g.player.lane, false);
          if (to < g.player.lane) inp.upKeyP = true;
          else if (to > g.player.lane) inp.downKeyP = true;
        }
      }
      if (g.player.hits === 0) vBefore = g.player.v;
    });
    expect(g.player.hits).toBe(1);
    expect(g.player.stun).toBeGreaterThan(0);
    expect(g.player.v).toBeLessThan(vBefore * 0.8);

    const h = new PetRaceGame(testEnv(6, 0, { pet: "honey" }));
    const pad = h.obs.find((o) => o.kind === "pad");
    expect(pad).toBeDefined();
    if (!pad) return;
    runUntil(h, () => h.player.pads > 0 || h.player.x > pad.x + 30, (inp) => {
      const row = h.rowAhead(h.player);
      if (!row) return;
      const to = row.x < pad.x ? pickLane(h.rowInfo(row, h.player), h.player.lane, false) : pad.lane;
      if (to < h.player.lane) inp.upKeyP = true;
      else if (to > h.player.lane) inp.downKeyP = true;
    });
    expect(h.player.pads).toBe(1);
    expect(h.player.boost).toBeGreaterThan(0);
    const v0 = h.player.v;
    runUntil(h, () => h.player.boost < 0.6);
    expect(h.player.v).toBeGreaterThan(v0);
    expect(h.player.v).toBeGreaterThan(h.player.p.vmax * 1.15);
  });

  it("đá rơi có báo trước; vách hẹp chặn không cho lấn vào", () => {
    const g = new PetRaceGame(testEnv(2, 1, { pet: "cloud" }));
    const rocks = g.obs.filter((o) => o.kind === "rock");
    expect(rocks.every((o) => o.state === "idle")).toBe(true);
    // viên đá đầu tiên: bóng hiện trước, đá chạm đất trước khi thú tới nơi
    const rock = rocks[0];
    runUntil(g, () => rock.state === "falling");
    expect(rock.x - g.player.x).toBeGreaterThan(100);
    const tFall = g.t;
    runUntil(g, () => rock.state === "landed");
    expect(g.t - tFall).toBeGreaterThan(0.7);
    expect(rock.x - g.player.x).toBeGreaterThan(25);

    const w = new PetRaceGame(testEnv(2, 1, { pet: "cloud" }));
    const wall = w.obs.find((o) => o.kind === "wall");
    expect(wall).toBeDefined();
    if (!wall) return;
    // đi làn giữa vào đoạn hẹp rồi thử lấn sang phía vách
    const d = bot(SKILLS[4], 2);
    runUntil(w, () => w.player.x > wall.x + 20, (inp, t) => d(w, inp, t));
    expect(w.wallAt(w.player.x)).toBe(wall.lane);
    expect(w.player.lane).not.toBe(wall.lane);
    const inp = emptyMiniInput();
    for (let i = 0; i < 3; i++) {
      clearEdges(inp);
      inp.upKeyP = wall.lane === 0;
      inp.downKeyP = wall.lane === 2;
      w.update(1 / 60, inp);
    }
    expect(w.player.lane).not.toBe(wall.lane);
  });

  it("render không ném lỗi ở mọi đường đua, mọi thời điểm và mọi tỉ lệ khung hình", () => {
    const ctx = fakeCtx();
    for (let tier = 0; tier < 3; tier++) {
      for (const [pet, si] of [["honey", 0], ["drake", 4], ["moss", 2]] as const) {
        const g = new PetRaceGame(testEnv(7 + tier, tier, { pet, petEvolved: pet === "drake" }));
        const drive = bot(SKILLS[si], 7);
        const inp = emptyMiniInput();
        let t = 0;
        let frame = 0;
        expect(() => g.render(ctx, VIEWS[0], 0)).not.toThrow();
        while (!g.done && t < 130) {
          clearEdges(inp);
          drive(g, inp, t);
          g.update(1 / 60, inp);
          t += 1 / 60;
          frame += 1;
          if (frame % 11 === 0) expect(() => g.render(ctx, VIEWS[frame % 3], t)).not.toThrow();
        }
        expect(g.done).toBe(true);
        expect(() => g.render(ctx, VIEWS[1], t)).not.toThrow();
      }
    }
  });

  it("factory `create` trả về đúng mini game", () => {
    const g = create(testEnv(1, 1, { pet: "star" }));
    expect(g).toBeInstanceOf(PetRaceGame);
    expect(g.done).toBe(false);
    expect(typeof g.finishEarly).toBe("function");
  });
});
