import { describe, expect, it } from "vitest";
import { newSave, normalizeSave, type SaveData } from "../core/save";
import type { MiniOutcome } from "../mini/types";
import { RELICS, RUNE_MAX, runeCost } from "./collections";
import { FORGE_BY_ID } from "./crafting";
import { Haven } from "./haven";
import { FULL_PLAYS_PER_DAY, MINI_DEFS, MINI_LIST } from "./minigames";
import { MINI_IDS } from "../mini/types";

const NOW = new Date(2026, 11, 26, 10, 0, 0).getTime();

function setup(save: SaveData = newSave()) {
  const log = { saved: 0, toasts: [] as string[] };
  const host = { save, toast: (t: string) => void log.toasts.push(t), sfx: () => {}, saved: () => void log.saved++ };
  return { save, haven: new Haven(host), log };
}

const outcome = (score: number, extra: Partial<MiniOutcome> = {}): MiniOutcome => ({ score, success: true, stats: [], ...extra });

/** Điểm vừa đủ một hạng ở độ khó cho trước. */
const scoreFor = (id: keyof typeof MINI_DEFS, tier: number, rank: number) => (rank <= 0 ? 0 : MINI_DEFS[id].ranks[tier][rank - 1]);

describe("Haven: chốt lượt chơi", () => {
  it("mọi mini game đều có ngưỡng hạng tăng dần ở cả ba độ khó", () => {
    expect(MINI_LIST.map((d) => d.id).sort()).toEqual([...MINI_IDS].sort());
    for (const d of MINI_LIST) {
      expect(d.ranks).toHaveLength(3);
      for (const th of d.ranks) {
        expect(th).toHaveLength(4);
        for (let i = 1; i < 4; i++) expect(th[i]).toBeGreaterThan(th[i - 1]);
      }
    }
  });

  it("ghi thưởng đúng một lần và đếm một lượt", () => {
    const { save, haven, log } = setup();
    const res = haven.settle("slime", 0, {}, outcome(scoreFor("slime", 0, 2)), false, NOW);
    expect(res.rank).toBe(2);
    expect(res.full).toBe(true);
    expect(save.gold).toBe(res.reward.gold);
    expect(save.haven.minis.slime?.plays).toBe(1);
    expect(haven.playsToday("slime", NOW)).toBe(1);
    expect(log.saved).toBe(1);
    for (const m of Object.keys(res.reward.mats ?? {})) {
      expect(save.haven.mats[m as keyof typeof save.haven.mats]).toBe(res.reward.mats?.[m as keyof typeof save.haven.mats]);
    }
  });

  it("lượt trắng tay (0 điểm) không có thưởng, không tính lượt và không tính nhiệm vụ", () => {
    const { save, haven } = setup();
    const gold0 = save.gold;
    const res = haven.settle("fishing", 0, {}, outcome(0), true, NOW);
    expect(res.rank).toBe(0);
    expect(res.reward.gold ?? 0).toBe(0);
    expect(res.reward.xp ?? 0).toBe(0);
    expect(res.reward.advXp ?? 0).toBe(0);
    expect(Object.keys(res.reward.mats ?? {})).toHaveLength(0);
    expect(save.gold).toBe(gold0);
    expect(haven.playsToday("fishing", NOW)).toBe(0);
    expect(save.haven.minis.fishing?.plays ?? 0).toBe(0);
    expect(res.fullLeft).toBe(FULL_PLAYS_PER_DAY);
    expect(res.questsDone).toHaveLength(0);
    // có điểm thì vẫn được tính như thường
    const ok = haven.settle("fishing", 0, {}, outcome(20), true, NOW);
    expect(ok.reward.gold ?? 0).toBeGreaterThan(0);
    expect(haven.playsToday("fishing", NOW)).toBe(1);
  });

  it("hạng càng cao thưởng càng nhiều, độ khó càng cao thưởng càng nhiều", () => {
    const golds: number[] = [];
    for (let rank = 0; rank <= 4; rank++) {
      const { haven } = setup();
      // đã có sẵn hạng cao nhất để loại phần thưởng "lần đầu đạt hạng"
      haven.save.haven.minis.archery = { plays: 9, best: [99999, 99999, 99999], rank: [4, 4, 4] };
      golds.push(haven.settle("archery", 0, {}, outcome(scoreFor("archery", 0, rank)), false, NOW).reward.gold ?? 0);
    }
    for (let i = 1; i < golds.length; i++) expect(golds[i]).toBeGreaterThan(golds[i - 1]);
    const tier = (t: number) => {
      const { haven } = setup();
      haven.save.haven.minis.archery = { plays: 9, best: [99999, 99999, 99999], rank: [4, 4, 4] };
      return haven.settle("archery", t, {}, outcome(scoreFor("archery", t, 2)), false, NOW).reward.gold ?? 0;
    };
    expect(tier(1)).toBeGreaterThan(tier(0));
    expect(tier(2)).toBeGreaterThan(tier(1));
  });

  it("sau số lượt thưởng đầy đủ trong ngày, thưởng giảm còn một phần; sang ngày mới thì hồi lại", () => {
    const { haven } = setup();
    haven.save.haven.minis.dodge = { plays: 9, best: [99999, 99999, 99999], rank: [4, 4, 4] };
    const score = scoreFor("dodge", 0, 2);
    const golds: number[] = [];
    for (let i = 0; i < FULL_PLAYS_PER_DAY + 1; i++) {
      const r = haven.settle("dodge", 0, {}, outcome(score), false, NOW + i * 1000);
      expect(r.full).toBe(i < FULL_PLAYS_PER_DAY);
      golds.push(r.reward.gold ?? 0);
    }
    expect(golds[FULL_PLAYS_PER_DAY]).toBeLessThan(golds[0] * 0.5);
    expect(haven.fullLeft("dodge", NOW)).toBe(0);
    const next = haven.settle("dodge", 0, {}, outcome(score), false, NOW + 86_400_000);
    expect(next.full).toBe(true);
    expect(next.reward.gold).toBe(golds[0]);
  });

  it("thưởng lần đầu đạt hạng chỉ có một lần", () => {
    const { haven } = setup();
    const score = scoreFor("sword", 0, 3);
    const a = haven.settle("sword", 0, {}, outcome(score), false, NOW);
    const b = haven.settle("sword", 0, {}, outcome(score), false, NOW + 1000);
    expect(a.notes).toContain("Thưởng lần đầu đạt hạng mới");
    expect(b.notes).not.toContain("Thưởng lần đầu đạt hạng mới");
    expect(b.reward.gold ?? 0).toBeLessThan(a.reward.gold ?? 0);
  });

  it("độ khó kế tiếp chỉ mở khi đạt hạng Bạc", () => {
    const { haven } = setup();
    expect(haven.tierUnlocked("mining", 1)).toBe(false);
    expect(haven.checkStart("mining", 1, {}).ok).toBe(false);
    const low = haven.settle("mining", 0, {}, outcome(scoreFor("mining", 0, 1)), false, NOW);
    expect(low.unlockedTier).toBeNull();
    expect(haven.tierUnlocked("mining", 1)).toBe(false);
    const ok = haven.settle("mining", 0, {}, outcome(scoreFor("mining", 0, 2)), false, NOW);
    expect(ok.unlockedTier).toBe(1);
    expect(haven.tierUnlocked("mining", 1)).toBe(true);
    expect(haven.tierUnlocked("mining", 2)).toBe(false);
    expect(haven.topTier("mining")).toBe(1);
  });

  it("kỷ lục chỉ tăng, không bị lượt kém hơn ghi đè", () => {
    const { haven } = setup();
    haven.settle("woodcut", 0, {}, outcome(scoreFor("woodcut", 0, 3)), false, NOW);
    const worse = haven.settle("woodcut", 0, {}, outcome(1), false, NOW);
    expect(worse.best).toBe(scoreFor("woodcut", 0, 3));
    expect(worse.newRecord).toBe(false);
    expect(haven.record("woodcut").rank[0]).toBe(3);
  });

  it("cá câu được vào Sổ Cá, cá đã có chỉ cộng dồn", () => {
    const { haven, save } = setup();
    const catches = [{ id: "minnow", size: 12, perfect: false }, { id: "minnow", size: 15, perfect: true }, { id: "khong_co", size: 9, perfect: false }];
    const res = haven.settle("fishing", 0, { bait: "worm" }, outcome(200, { detail: { catches }, loot: { fish_meat: 2 } }), false, NOW);
    const first = Object.keys(save.haven.fish);
    expect(first).toHaveLength(res.newFish.length);
    if (first.length) {
      expect(save.haven.fish[first[0]].n).toBe(2);
      expect(save.haven.fish[first[0]].best).toBe(15);
    }
    expect(save.haven.mats.fish_meat).toBeGreaterThanOrEqual(2);
  });

  it("cổ vật không bao giờ trùng; đủ bộ rồi thì đổi thành vàng", () => {
    const { haven, save } = setup();
    haven.settle("dig", 0, {}, outcome(100, { detail: { relics: 5 } }), false, NOW);
    expect(save.haven.relics).toHaveLength(5);
    expect(new Set(save.haven.relics).size).toBe(5);
    haven.settle("dig", 0, {}, outcome(100, { detail: { relics: RELICS.length } }), false, NOW + 5000);
    expect(save.haven.relics).toHaveLength(RELICS.length);
    expect(new Set(save.haven.relics).size).toBe(RELICS.length);
  });
});

describe("Haven: chế tác an toàn", () => {
  const stock = (save: SaveData) => {
    save.gold = 5000;
    save.haven.mats = { diamond_shard: 3, coal: 10, refine_dust: 10, iron_ore: 40, copper_ore: 40, wood: 40, herb: 9, slime_essence: 9 };
  };

  it("xem trước công thức không trừ gì cả", () => {
    const { haven, save } = setup();
    stock(save);
    const before = JSON.stringify(save.haven.mats);
    const chk = haven.checkStart("forge", 0, { recipe: "stone" });
    expect(chk.ok).toBe(true);
    expect(chk.mats).toEqual(FORGE_BY_ID.stone.mats);
    expect(JSON.stringify(save.haven.mats)).toBe(before);
    expect(save.gold).toBe(5000);
    expect(save.haven.pending).toBeNull();
  });

  it("thiếu nguyên liệu thì không bắt đầu và không trừ", () => {
    const { haven, save } = setup();
    const chk = haven.begin("forge", 0, { recipe: "stone" });
    expect(chk.ok).toBe(false);
    expect(save.haven.pending).toBeNull();
    expect(save.gold).toBe(0);
  });

  it("bắt đầu thì trừ đúng chi phí; rời giữa chừng hoàn lại đúng một lần", () => {
    const { haven, save } = setup();
    stock(save);
    expect(haven.begin("forge", 0, { recipe: "stone" }).ok).toBe(true);
    expect(save.haven.mats.diamond_shard).toBe(2);
    expect(save.haven.mats.coal).toBe(8);
    expect(save.gold).toBe(5000 - FORGE_BY_ID.stone.gold);
    expect(haven.refundPending()).toBe(true);
    expect(haven.refundPending()).toBe(false);
    expect(save.haven.mats.diamond_shard).toBe(3);
    expect(save.haven.mats.coal).toBe(10);
    expect(save.gold).toBe(5000);
  });

  it("tắt game giữa lượt rèn: lần tải sau trả lại nguyên liệu, không nhân đôi", () => {
    const { haven, save } = setup();
    stock(save);
    haven.begin("forge", 0, { recipe: "stone" });
    const reloaded = normalizeSave(JSON.parse(JSON.stringify(save)));
    expect(reloaded.haven.pending).toBeNull();
    expect(reloaded.haven.mats.diamond_shard).toBe(3);
    expect(reloaded.gold).toBe(5000);
    const again = normalizeSave(JSON.parse(JSON.stringify(reloaded)));
    expect(again.haven.mats.diamond_shard).toBe(3);
    expect(again.gold).toBe(5000);
  });

  it("rèn xong thì nhận sản phẩm, không còn gì để hoàn", () => {
    const { haven, save } = setup();
    stock(save);
    haven.begin("forge", 0, { recipe: "stone" });
    const res = haven.settle("forge", 0, { recipe: "stone" }, outcome(97), false, NOW);
    expect(res.headline).toContain("Hoàn Mỹ");
    expect(save.haven.mats.enh_stone).toBe(3);
    expect(save.haven.pending).toBeNull();
    expect(haven.refundPending()).toBe(false);
    expect(save.haven.mats.diamond_shard).toBe(2);
  });

  it("độ chính xác thấp vẫn ra sản phẩm cơ bản: kỹ năng chỉ cộng thêm", () => {
    const { haven, save } = setup();
    stock(save);
    haven.begin("forge", 0, { recipe: "stone" });
    haven.settle("forge", 0, { recipe: "stone" }, outcome(5), false, NOW);
    expect(save.haven.mats.enh_stone).toBe(1);
  });

  it("rèn trang bị cho ra đúng một món đồ trong túi", () => {
    const { haven, save } = setup();
    stock(save);
    const id = Object.keys(FORGE_BY_ID).find((k) => FORGE_BY_ID[k].kind === "gear" && FORGE_BY_ID[k].tier?.id === "rare") as string;
    save.haven.mats = { ...save.haven.mats, ...Object.fromEntries(Object.keys(FORGE_BY_ID[id].mats).map((m) => [m, 99])) };
    const n = save.inventory.length;
    expect(haven.begin("forge", 0, { recipe: id }).ok).toBe(true);
    const res = haven.settle("forge", 0, { recipe: id }, outcome(85), false, NOW);
    expect(save.inventory.length).toBe(n + 1);
    expect(res.reward.items).toHaveLength(1);
    expect(res.reward.items?.[0].rarity).toBe("rare");
  });

  it("pha thuốc: công thức đã biết ra bình thuốc; thử nghiệm đúng tổ hợp mở công thức mới", () => {
    const { haven, save } = setup();
    save.haven.mats = { herb: 9, slime_essence: 9, magic_bark: 3 };
    expect(haven.checkStart("alchemy", 0, { recipe: "potion_atk" }).ok).toBe(false);
    expect(haven.begin("alchemy", 0, { recipe: "potion_hp" }).ok).toBe(true);
    haven.settle("alchemy", 0, { recipe: "potion_hp" }, outcome(90), false, NOW);
    expect(save.haven.potions.hp).toBe(3);
    const exp = ["slime_essence", "magic_bark", "herb"];
    expect(haven.begin("alchemy", 0, { experiment: exp }).ok).toBe(true);
    const res = haven.settle("alchemy", 0, { experiment: exp }, outcome(70), false, NOW);
    expect(save.haven.recipes).toContain("potion_atk");
    expect(save.haven.potions.atk).toBe(2);
    expect(res.notes.join(" ")).toContain("Khám phá công thức mới");
  });

  it("mẻ thuốc hỏng mất nguyên liệu nhưng không cho sản phẩm", () => {
    const { haven, save } = setup();
    save.haven.mats = { herb: 2, slime_essence: 1 };
    haven.begin("alchemy", 0, { recipe: "potion_hp" });
    const res = haven.settle("alchemy", 0, { recipe: "potion_hp" }, outcome(10), false, NOW);
    expect(save.haven.potions.hp).toBe(0);
    expect(res.headline).toBe("Mẻ thuốc hỏng");
    expect(save.haven.mats.herb ?? 0).toBe(0);
  });

  it("khắc cổ ngữ trừ đúng chi phí và dừng ở cấp tối đa", () => {
    const { haven, save } = setup();
    save.gold = 99999;
    save.haven.mats = { rune_fragment: 99, combat_token: 99 };
    for (let i = 0; i < RUNE_MAX; i++) expect(haven.engrave("might")).toBe(true);
    expect(save.haven.runes.might).toBe(RUNE_MAX);
    expect(runeCost("might", RUNE_MAX)).toBeNull();
    const gold = save.gold;
    expect(haven.engrave("might")).toBe(false);
    expect(save.gold).toBe(gold);
  });

  it("thiếu nguyên liệu thì không khắc được", () => {
    const { haven, save } = setup();
    save.gold = 99999;
    expect(haven.engrave("guard")).toBe(false);
    expect(save.haven.runes.guard).toBe(0);
    expect(save.gold).toBe(99999);
  });
});

describe("Haven: thú cưng", () => {
  it("cho ăn tốn bánh, tăng kinh nghiệm và thân thiết", () => {
    const { haven, save } = setup();
    expect(haven.feedPet("honey")).toBe(false);
    save.haven.mats.pet_food = 2;
    expect(haven.feedPet("honey")).toBe(true);
    expect(save.haven.mats.pet_food).toBe(1);
    expect(save.haven.pets.owned.honey.xp + save.haven.pets.owned.honey.lv * 100).toBeGreaterThan(100);
    expect(save.haven.pets.owned.honey.bond).toBeGreaterThan(0);
  });

  it("nhận nuôi cần đủ Vé Đua và chỉ trừ một lần", () => {
    const { haven, save } = setup();
    expect(haven.adoptPet("cloud")).toBe(false);
    save.haven.mats.race_token = 5;
    expect(haven.adoptPet("cloud")).toBe(true);
    expect(save.haven.mats.race_token).toBe(2);
    expect(haven.adoptPet("cloud")).toBe(false);
    expect(save.haven.mats.race_token).toBe(2);
  });

  it("tiến hoá cần cấp 5 và nguyên liệu, chỉ một lần", () => {
    const { haven, save } = setup();
    save.haven.mats = { elemental_essence: 2, nature_essence: 4 };
    expect(haven.evolvePet("honey")).toBe(false);
    save.haven.pets.owned.honey.lv = 5;
    expect(haven.evolvePet("honey")).toBe(true);
    expect(haven.evolvePet("honey")).toBe(false);
    expect(save.haven.mats.elemental_essence).toBe(1);
  });

  it("đua xong: thú thi đấu nhận kinh nghiệm, về nhất được tính thắng và lưu thời gian tốt nhất", () => {
    const { haven, save } = setup();
    const out = outcome(scoreFor("petrace", 0, 3), { detail: { place: 1, time: 41.5, track: "track0" }, events: [{ type: "race" }, { type: "race_win" }] });
    const res = haven.settle("petrace", 0, { pet: "honey" }, out, false, NOW);
    expect(save.haven.pets.raceWins).toBe(1);
    expect(save.haven.pets.raceBest.track0).toBe(41.5);
    expect(res.reward.petXp ?? 0).toBeGreaterThan(0);
    haven.settle("petrace", 0, { pet: "honey" }, outcome(10, { detail: { place: 3, time: 50, track: "track0" } }), false, NOW);
    expect(save.haven.pets.raceBest.track0).toBe(41.5);
  });
});
