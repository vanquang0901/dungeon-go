import { describe, expect, it } from "vitest";
import { Rng } from "../core/rng";
import { addXp, masteryLevel, MAX_LEVEL, MAX_MASTERY, newSave, normalizeSave, xpForLevel } from "../core/save";
import { ITEM_BASES, RARITIES, RARITY_INFO, type Slot } from "../data/equipment";
import { DIFFICULTIES, MONSTERS, waveDmgScale, waveHpScale } from "../data/monsters";
import { TIER_INFO, UPGRADES } from "../data/upgrades";
import { TOTAL_WAVES, WAVES } from "../data/waves";
import { WEAPONS } from "../data/weapons";
import {
  baseOf, canEnhance, canUseOffhand, createItem, enhanceCost, equippedItems, equipTotals, findFusionFodder,
  itemPower, itemStats, rollLoot, weaponKindOf,
} from "./items";
import { applyUpgrade, lootIlvl, newRun, rollUpgradeChoices, stacksOf, upgradeEligible } from "./run";
import { computeStats, powerScore } from "./stats";

describe("nội dung MVP theo GDD", () => {
  it("một run có đúng 15 wave, đánh số liên tục", () => {
    expect(TOTAL_WAVES).toBe(15);
    expect(WAVES.map((w) => w.n)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it("các mốc wave đúng với GDD mục 6.1", () => {
    const w = (n: number) => WAVES[n - 1];
    const keys = (n: number) => w(n).groups.flatMap((g) => g.spawns.map((s) => s.key));
    expect(w(4).kind).toBe("elite");
    expect(w(5).kind).toBe("miniboss");
    expect(w(5).boss).toBe("king_slime");
    expect(w(7).kind).toBe("hazard");
    expect(w(7).hazard).toBeTruthy();
    expect(keys(8)).toContain("fairy");
    expect(w(9).kind).toBe("elite");
    expect(new Set(keys(9).filter((k) => MONSTERS[k].tier === "elite")).size).toBe(2);
    expect(w(10).kind).toBe("guardian");
    expect(w(10).boss).toBe("treant");
    expect(keys(12)).toContain("gold_slime");
    expect(w(13).kind).toBe("event");
    expect(w(13).surviveFor).toBeGreaterThan(0);
    expect(w(14).kind).toBe("elite");
    expect(w(15).kind).toBe("final");
    expect(w(15).boss).toBe("nyx");
  });

  it("mọi quái trong wave đều có định nghĩa, ID là duy nhất", () => {
    for (const wave of WAVES) {
      for (const g of wave.groups) for (const s of g.spawns) expect(MONSTERS[s.key], `${wave.n}:${s.key}`).toBeDefined();
    }
    const ids = Object.values(MONSTERS).map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("đủ số lượng quái, elite, boss và vũ khí của MVP", () => {
    const tiers = Object.values(MONSTERS).filter((m) => m.key !== "dummy").map((m) => m.tier);
    expect(tiers.filter((t) => t === "normal").length).toBeGreaterThanOrEqual(6);
    expect(tiers.filter((t) => t === "elite").length).toBe(2);
    expect(tiers.filter((t) => t === "boss").length).toBe(3);
    expect(Object.keys(WEAPONS).sort()).toEqual(["bow", "greatsword", "staff", "sword"]);
    for (const w of Object.values(WEAPONS)) {
      expect(Object.keys(w.abilities).sort()).toEqual(["e", "q", "r", "rmb"]);
    }
  });

  it("độ khó và wave càng cao thì quái càng trâu", () => {
    for (let i = 1; i < DIFFICULTIES.length; i++) {
      expect(DIFFICULTIES[i].hp).toBeGreaterThan(DIFFICULTIES[i - 1].hp);
      expect(DIFFICULTIES[i].dmg).toBeGreaterThan(DIFFICULTIES[i - 1].dmg);
    }
    expect(waveHpScale(1)).toBe(1);
    expect(waveHpScale(15)).toBeGreaterThan(waveHpScale(8));
    expect(waveDmgScale(15)).toBeGreaterThan(waveDmgScale(8));
    expect(lootIlvl(14, 2)).toBeGreaterThan(lootIlvl(14, 1));
  });
});

describe("Run Upgrade", () => {
  it("có ít nhất 20 nâng cấp, ID duy nhất, đủ bốn bậc", () => {
    expect(UPGRADES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    for (const t of [1, 2, 3, 4] as const) {
      expect(TIER_INFO[t]).toBeDefined();
      expect(UPGRADES.some((u) => u.tier === t)).toBe(true);
    }
  });

  it("mỗi lần chọn ra 3 nâng cấp khác nhau và hợp lệ với vũ khí", () => {
    for (const weapon of ["sword", "greatsword", "bow", "staff"] as const) {
      const run = newRun(1234, 0, weapon);
      for (let wave = 1; wave <= 14; wave++) {
        const ch = rollUpgradeChoices(run, wave, wave % 5 === 0);
        expect(ch).toHaveLength(3);
        expect(new Set(ch.map((c) => c.id)).size).toBe(3);
        for (const c of ch) expect(upgradeEligible(run, c, wave)).toBe(true);
        applyUpgrade(run, ch[0]);
      }
      expect(run.picks.reduce((n, p) => n + p.stacks, 0)).toBe(14);
    }
  });

  it("cùng seed cho cùng lựa chọn", () => {
    const a = rollUpgradeChoices(newRun(77, 0, "bow"), 3, false).map((u) => u.id);
    const b = rollUpgradeChoices(newRun(77, 0, "bow"), 3, false).map((u) => u.id);
    expect(a).toEqual(b);
  });

  it("nâng cấp cộng dồn tới giới hạn rồi không xuất hiện nữa", () => {
    const run = newRun(5, 0, "sword");
    const u = UPGRADES.find((x) => x.max > 1 && !x.requiresAny && !x.weapons && !x.minWave);
    expect(u).toBeDefined();
    if (!u) return;
    for (let i = 0; i < u.max; i++) {
      expect(upgradeEligible(run, u, 1)).toBe(true);
      applyUpgrade(run, u);
    }
    expect(stacksOf(run, u.id)).toBe(u.max);
    expect(upgradeEligible(run, u, 1)).toBe(false);
    for (const k of Object.keys(u.mods) as (keyof typeof u.mods)[]) {
      expect(run.mods[k]).toBeCloseTo((u.mods[k] ?? 0) * u.max);
    }
  });
});

describe("trang bị", () => {
  it("mẫu đồ có ID duy nhất và phủ đủ 7 ô, 4 loại vũ khí", () => {
    expect(new Set(ITEM_BASES.map((b) => b.id)).size).toBe(ITEM_BASES.length);
    const slots = new Set(ITEM_BASES.map((b) => b.slot));
    for (const s of ["head", "armor", "pants", "gloves", "boots", "mainHand", "offHand"] as Slot[]) expect(slots.has(s)).toBe(true);
    const kinds = new Set(ITEM_BASES.filter((b) => b.slot === "mainHand").map((b) => b.weaponType));
    expect([...kinds].sort()).toEqual(["bow", "greatsword", "staff", "sword"]);
  });

  it("đồ rơi luôn có rarity nằm trong khoảng của mẫu và đúng số affix", () => {
    const rng = new Rng(99);
    for (let i = 0; i < 400; i++) {
      const it = rollLoot(rng, { ilvl: 1 + (i % 30), luck: i % 5 });
      const base = baseOf(it);
      const r = RARITIES.indexOf(it.rarity);
      expect(r).toBeGreaterThanOrEqual(RARITIES.indexOf(base.minRarity));
      expect(r).toBeLessThanOrEqual(RARITIES.indexOf(base.maxRarity));
      expect(it.affixes).toHaveLength(RARITY_INFO[it.rarity].affixes);
      expect(it.star).toBeGreaterThanOrEqual(1);
      expect(it.star).toBeLessThanOrEqual(3);
    }
  });

  it("rarity, sao, item level và cường hoá là các trục sức mạnh tách biệt", () => {
    const mk = (rarity: (typeof RARITIES)[number], ilvl: number, star: number) =>
      createItem("weapon_iron_sword", rarity, ilvl, new Rng(3), star);
    const base = mk("common", 1, 1);
    expect(itemPower(mk("common", 5, 1))).toBeGreaterThan(itemPower(base));
    expect(itemPower(mk("common", 1, 3))).toBeGreaterThan(itemPower(base));
    const plus = mk("common", 1, 1);
    plus.enh = 3;
    expect(itemPower(plus)).toBeGreaterThan(itemPower(base));
    expect(itemStats(plus).atk ?? 0).toBeGreaterThan(itemStats(base).atk ?? 0);
  });

  it("cường hoá đắt dần và dừng ở giới hạn của rarity", () => {
    const it = createItem("weapon_iron_sword", "common", 1, new Rng(3));
    let last = 0;
    while (canEnhance(it)) {
      const c = enhanceCost(it);
      expect(c.gold).toBeGreaterThan(last);
      last = c.gold;
      it.enh += 1;
    }
    expect(it.enh).toBe(RARITY_INFO.common.maxEnh);
  });

  it("hợp nhất chỉ dùng món trùng mẫu chưa mặc", () => {
    const rng = new Rng(8);
    const a = createItem("boots_leather", "common", 1, rng);
    const b = createItem("boots_leather", "uncommon", 2, rng);
    const c = createItem("gloves_leather", "common", 1, rng);
    expect(findFusionFodder(a, [a, b, c], {})?.uid).toBe(b.uid);
    expect(findFusionFodder(a, [a, b, c], { boots: b.uid })).toBeNull();
    expect(findFusionFodder(c, [a, b, c], {})).toBeNull();
  });

  it("vũ khí hai tay khoá tay phụ và không cộng chỉ số của khiên", () => {
    const save = newSave();
    const oneHand = equippedItems(save.inventory, save.equipped);
    expect(weaponKindOf(oneHand)).toBe("sword");
    expect(canUseOffhand(oneHand)).toBe(true);
    expect(oneHand.offHand).toBeDefined();

    const gs = save.inventory.find((i) => baseOf(i).weaponType === "greatsword");
    expect(gs).toBeDefined();
    if (!gs) return;
    expect(baseOf(gs).twoHanded).toBe(true);
    const twoHand = equippedItems(save.inventory, { ...save.equipped, mainHand: gs.uid });
    expect(canUseOffhand(twoHand)).toBe(false);
    expect(twoHand.offHand).toBeUndefined();
    const shield = oneHand.offHand;
    if (!shield) return;
    const shieldStat = baseOf(shield).main.stat;
    const withShield = equipTotals({ ...twoHand, offHand: shield })[shieldStat] ?? 0;
    expect(equipTotals(twoHand)[shieldStat] ?? 0).toBeLessThan(withShield);
  });
});

describe("chỉ số nhân vật", () => {
  it("cấp độ, thuần thục và nâng cấp trong run đều làm mạnh lên", () => {
    const save = newSave();
    const s0 = computeStats(save, null);
    expect(s0.weapon).toBe("sword");
    expect(s0.maxHp).toBeGreaterThan(0);

    const leveled = { ...save, level: 10 };
    const s1 = computeStats(leveled, null);
    expect(s1.atk).toBeGreaterThan(s0.atk);
    expect(s1.maxHp).toBeGreaterThan(s0.maxHp);

    const mastered = { ...save, mastery: { ...save.mastery, sword: 1e9 } };
    expect(computeStats(mastered, null).dmgMult).toBeGreaterThan(s0.dmgMult);
    expect(computeStats(mastered, null).masteryLevel).toBe(MAX_MASTERY);

    const run = newRun(1, 0, "sword");
    const dmgUp = UPGRADES.find((u) => (u.mods.dmgPct ?? 0) > 0 && !u.requiresAny);
    expect(dmgUp).toBeDefined();
    if (dmgUp) applyUpgrade(run, dmgUp);
    expect(computeStats(save, run.mods).dmgMult).toBeGreaterThan(s0.dmgMult);
    expect(powerScore(s1)).toBeGreaterThan(powerScore(s0));
  });
});

describe("lưu tiến trình", () => {
  it("save mới có đủ 4 loại vũ khí và đang cầm một món", () => {
    const save = newSave();
    const kinds = new Set(save.inventory.map((i) => baseOf(i).weaponType).filter(Boolean));
    expect(kinds.size).toBe(4);
    expect(save.equipped.mainHand).toBeTruthy();
  });

  it("dữ liệu hỏng được thay bằng save mới", () => {
    for (const bad of [null, undefined, 42, "x", [], { version: 99 }]) {
      const s = normalizeSave(bad);
      expect(s.version).toBe(1);
      expect(s.equipped.mainHand).toBeTruthy();
      expect(s.inventory.length).toBeGreaterThan(0);
    }
  });

  it("đọc lại save qua JSON vẫn giữ nguyên tiến trình", () => {
    const save = newSave();
    save.gold = 321;
    save.level = 7;
    save.difficultyUnlocked = 2;
    save.difficulty = 2;
    const back = normalizeSave(JSON.parse(JSON.stringify(save)));
    expect(back.gold).toBe(321);
    expect(back.level).toBe(7);
    expect(back.difficulty).toBe(2);
    expect(back.inventory.map((i) => i.uid)).toEqual(save.inventory.map((i) => i.uid));
    expect(back.equipped).toEqual(save.equipped);
  });

  it("gỡ trang bị trỏ tới món không tồn tại hoặc sai ô, và luôn còn vũ khí", () => {
    const save = newSave();
    const raw = JSON.parse(JSON.stringify(save));
    raw.equipped.head = "khong-co";
    raw.equipped.boots = raw.equipped.mainHand;
    raw.inventory = raw.inventory.filter((i: { uid: string }) => i.uid !== raw.equipped.mainHand);
    raw.inventory.push({ uid: "rac", baseId: "mau-khong-ton-tai", rarity: "common", star: 1, ilvl: 1, enh: 0, affixes: [] });
    raw.gold = -50;
    raw.difficulty = 3;
    const s = normalizeSave(raw);
    expect(s.equipped.head).toBeUndefined();
    expect(s.equipped.boots).toBeUndefined();
    expect(s.inventory.some((i) => i.uid === "rac")).toBe(false);
    const main = s.inventory.find((i) => i.uid === s.equipped.mainHand);
    expect(main && baseOf(main).slot).toBe("mainHand");
    expect(s.gold).toBe(0);
    expect(s.difficulty).toBe(0);
  });

  it("kinh nghiệm lên cấp đúng ngưỡng và dừng ở cấp tối đa", () => {
    const save = newSave();
    expect(addXp(save, xpForLevel(1) - 1)).toBe(0);
    expect(addXp(save, 1)).toBe(1);
    expect(save.level).toBe(2);
    expect(save.xp).toBe(0);
    addXp(save, 1e12);
    expect(save.level).toBe(MAX_LEVEL);
    expect(masteryLevel(0).level).toBe(0);
    expect(masteryLevel(1e12).level).toBe(MAX_MASTERY);
  });
});
