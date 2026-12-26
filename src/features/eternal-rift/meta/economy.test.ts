import { describe, expect, it } from "vitest";
import { newSave, normalizeSave } from "../core/save";
import { BAITS, FISH, FISH_RARITY, RELICS, RUNE_MAX, runeCost, RUNES } from "./collections";
import { BREW_INGREDIENTS, BREW_RECIPES, brewCost, FORGE_RECIPES, matchExperiment } from "./crafting";
import { ZONES } from "./expedition";
import { MAT_BY_ID, MAT_IDS, type MatBag, type MatId, MATERIALS } from "./materials";
import { MINI_LIST } from "./minigames";
import { EVOLVE_COST, PETS, TRACKS } from "./pets";
import { newHaven, normalizeHaven } from "./progress";
import { ADV_MAX_LEVEL, DAILY_POOL, MILESTONES, trackReward, WEEKLY_POOL } from "./quests";

const keys = (b: MatBag | undefined) => Object.keys(b ?? {}) as MatId[];

describe("Kinh tế Rift Haven", () => {
  it("mọi nguyên liệu đều có nơi dùng thật (không có tài nguyên vô dụng)", () => {
    const sinks = new Set<MatId>();
    for (const r of FORGE_RECIPES) keys(r.mats).forEach((m) => sinks.add(m));
    for (const r of BREW_RECIPES) keys(brewCost(r)).forEach((m) => sinks.add(m));
    for (const r of RUNES) for (let lv = 0; lv < RUNE_MAX; lv++) keys(runeCost(r.id, lv)?.mats).forEach((m) => sinks.add(m));
    for (const b of BAITS) keys(b.cost).forEach((m) => sinks.add(m));
    for (const z of ZONES) keys(z.supplies).forEach((m) => sinks.add(m));
    keys(EVOLVE_COST).forEach((m) => sinks.add(m));
    sinks.add("enh_stone"); // cường hoá trang bị
    sinks.add("pet_food"); // cho thú ăn
    sinks.add("race_token"); // nhận nuôi thú
    const useless = MAT_IDS.filter((m) => !sinks.has(m));
    expect(useless).toEqual([]);
  });

  it("mọi nguyên liệu đều có nguồn kiếm được", () => {
    const src = new Set<MatId>();
    for (const d of MINI_LIST) {
      keys(d.base.mats).forEach((m) => src.add(m));
      for (const b of d.bonus ?? []) keys(b.mats).forEach((m) => src.add(m));
    }
    for (const z of ZONES) z.loot.forEach((l) => src.add(l.mat));
    for (const r of BREW_RECIPES) if (r.mat) src.add(r.mat);
    for (const q of [...DAILY_POOL, ...WEEKLY_POOL, ...MILESTONES]) keys(q.reward.mats).forEach((m) => src.add(m));
    for (let lv = 1; lv <= ADV_MAX_LEVEL; lv++) keys(trackReward(lv).mats).forEach((m) => src.add(m));
    src.add("enh_stone");
    expect(MAT_IDS.filter((m) => !src.has(m))).toEqual([]);
  });

  it("mỗi nguyên liệu có mô tả nguồn và công dụng để hiện trong Sổ Tay", () => {
    expect(new Set(MAT_IDS).size).toBe(MATERIALS.length);
    for (const m of MATERIALS) {
      expect(m.name.length).toBeGreaterThan(1);
      expect(m.source.length).toBeGreaterThan(2);
      expect(m.use.length).toBeGreaterThan(2);
      expect(m.value).toBeGreaterThan(0);
    }
  });

  it("nội dung đủ theo yêu cầu: ≥10 loài cá, ≥8 tài nguyên mỏ, ≥6 thú cưng, 3 đường đua khác nhau", () => {
    expect(FISH.filter((f) => f.shape !== "boot").length).toBeGreaterThanOrEqual(10);
    expect(new Set(FISH.map((f) => f.id)).size).toBe(FISH.length);
    expect(new Set(FISH.map((f) => FISH_RARITY[f.rarity].order)).size).toBeGreaterThanOrEqual(4);
    const ores: MatId[] = ["stone", "coal", "copper_ore", "iron_ore", "silver_ore", "gold_ore", "magic_crystal", "diamond_shard"];
    for (const o of ores) expect(MAT_BY_ID[o]).toBeTruthy();
    for (const w of ["wood", "ancient_wood", "magic_bark", "nature_essence"] as MatId[]) expect(MAT_BY_ID[w]).toBeTruthy();
    expect(PETS.length).toBeGreaterThanOrEqual(6);
    expect(TRACKS).toHaveLength(3);
    expect(new Set(TRACKS.map((t) => t.name)).size).toBe(3);
    expect(RELICS.length).toBeGreaterThanOrEqual(10);
  });

  it("thú cưng không tạo chênh lệch lớn: chỉ số đua nằm trong khoảng hẹp và tổng điểm gần nhau", () => {
    const totals = PETS.map((p) => p.speed + p.stamina + p.handling + p.skill);
    for (const p of PETS) for (const v of [p.speed, p.stamina, p.handling, p.skill]) {
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(5);
    }
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(3);
  });

  it("công thức pha chế: nguyên liệu nằm trong danh sách thử nghiệm và tổ hợp không trùng nhau", () => {
    const sigs = new Set<string>();
    for (const r of BREW_RECIPES) {
      for (const m of r.ingredients) expect(BREW_INGREDIENTS).toContain(m);
      const sig = [...r.ingredients].sort().join("|");
      expect(sigs.has(sig)).toBe(false);
      sigs.add(sig);
      expect(matchExperiment([...r.ingredients].reverse())?.id).toBe(r.id);
      expect(r.yield[2]).toBeGreaterThanOrEqual(r.yield[0]);
    }
    expect(matchExperiment(["herb", "herb", "herb"])).toBeNull();
  });

  it("công thức rèn: bậc cao tốn nhiều hơn, đòi tay nghề cao hơn", () => {
    const tier = (id: string) => FORGE_RECIPES.filter((r) => r.tier?.id === id);
    expect(tier("rare").length).toBeGreaterThanOrEqual(8);
    for (const r of tier("epic")) {
      const rare = FORGE_RECIPES.find((x) => x.tier?.id === "rare" && x.target?.id === r.target?.id);
      expect(rare).toBeTruthy();
      if (!rare) continue;
      expect(r.gold).toBeGreaterThan(rare.gold);
      expect(r.level).toBeGreaterThan(rare.level);
      const sum = (b: MatBag) => keys(b).reduce((s, m) => s + (b[m] ?? 0) * MAT_BY_ID[m].value, 0);
      expect(sum(r.mats)).toBeGreaterThan(sum(rare.mats));
    }
  });
});

describe("Lưu tiến trình Haven", () => {
  it("save cũ chưa có phần Haven vẫn tải được với giá trị mặc định, giữ nguyên tiến trình cũ", () => {
    const old = JSON.parse(JSON.stringify(newSave()));
    delete old.haven;
    old.gold = 777;
    old.level = 9;
    const s = normalizeSave(old);
    expect(s.gold).toBe(777);
    expect(s.level).toBe(9);
    expect(s.version).toBe(1);
    expect(s.haven).toEqual(newHaven());
    expect(s.haven.pets.owned.honey).toBeTruthy();
  });

  it("ghi rồi đọc lại giữ nguyên toàn bộ tiến trình Haven", () => {
    const s = newSave();
    s.haven.mats = { wood: 12, pearl: 2 };
    s.haven.minis.fishing = { plays: 4, best: [320, 0, 0], rank: [2, 0, 0] };
    s.haven.fish.koi = { n: 2, best: 61.5 };
    s.haven.relics = ["sun_coin"];
    s.haven.potions.atk = 3;
    s.haven.carry.atk = false;
    s.haven.runes.might = 2;
    s.haven.recipes.push("potion_atk");
    s.haven.craft.forgeXp = 130;
    s.haven.pets.owned.cloud = { lv: 3, xp: 10, bond: 40, evolved: false };
    s.haven.pets.active = "cloud";
    s.haven.pets.raceBest.track0 = 38.2;
    s.haven.board.advXp = 240;
    s.haven.board.trackClaimed = 1;
    s.haven.daily = { day: "2026-12-26", plays: { fishing: 2 } };
    const back = normalizeSave(JSON.parse(JSON.stringify(s)));
    expect(back.haven).toEqual(s.haven);
  });

  it("dữ liệu Haven hỏng được sửa về giá trị an toàn thay vì làm hỏng game", () => {
    const h = normalizeHaven({
      mats: { wood: -5, pearl: "abc", khong_co: 9, coal: 3.9 },
      minis: { fishing: { plays: -2, best: "x", rank: [9, -1, 2] }, la: { plays: 3 } },
      potions: { hp: 1e9, atk: -3 },
      runes: { might: 99, guard: -1 },
      relics: ["sun_coin", "sun_coin", 5],
      pets: { owned: { honey: { lv: 0, xp: -9, bond: 500, evolved: 1 } }, active: "khong_co" },
      board: { advXp: -50, trackClaimed: "nhieu", daily: [{ id: 5 }, { id: "d_x", progress: -3 }], rerolls: -1 },
      pending: { kind: "khac", mats: { wood: 3 } },
      seen: "khong_phai_mang",
    });
    expect(h.mats).toEqual({ coal: 3 });
    expect(h.minis.fishing).toEqual({ plays: 0, best: [0, 0, 0], rank: [4, 0, 2] });
    expect(Object.keys(h.minis)).toEqual(["fishing"]);
    expect(h.potions.hp).toBe(99);
    expect(h.potions.atk).toBe(0);
    expect(h.runes.might).toBe(5);
    expect(h.runes.guard).toBe(0);
    expect(h.relics).toEqual(["sun_coin"]);
    expect(h.pets.owned.honey).toEqual({ lv: 1, xp: 0, bond: 100, evolved: true });
    expect(h.pets.active).toBe("honey");
    expect(h.board.advXp).toBe(0);
    expect(h.board.trackClaimed).toBe(0);
    expect(h.board.daily).toEqual([{ id: "d_x", progress: 0, claimed: false }]);
    expect(h.pending).toBeNull();
    expect(h.seen).toEqual([]);
    expect(normalizeHaven(null)).toEqual(newHaven());
    expect(normalizeHaven("rac")).toEqual(newHaven());
  });
});
