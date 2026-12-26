/**
 * Haven: bộ điều khiển mọi hoạt động ngoài Rift (mini game, chế tác, thú cưng,
 * Bảng Phiêu Lưu, thám hiểm, bia cổ ngữ). Không đụng DOM hay canvas nên chạy
 * được trong vitest. Game chỉ gọi vào đây; đây là nơi duy nhất quyết định một
 * lượt chơi được thưởng gì và ghi nó vào save đúng một lần.
 */

import { Rng } from "../core/rng";
import type { SaveData } from "../core/save";
import { type Item, ITEM_BASES, type Rarity, RARITY_INFO, rarityIndex } from "../data/equipment";
import { canEnhance, createItem, equippedItems, itemName, weaponKindOf } from "../game/items";
import type { RunState } from "../game/run";
import type { SfxName } from "../game/sfx";
import type { MiniId, MiniOptions, MiniOutcome, MiniStat } from "../mini/types";
import { BAIT_BY_ID, FISH_BY_ID, RELIC_GOLD_PCT, RELICS, RUNE_BY_ID, RUNE_MAX, runeCost } from "./collections";
import {
  BREW_BY_ID, brewCost, brewQuality, BREW_QUALITY, CRAFT_XP, craftLevel, FORGE_BY_ID, FORGE_QUALITY, forgeQuality,
  type ForgeRecipe, matchExperiment, POTION_INFO, type Quality, stonesFor,
} from "./crafting";
import {
  cancelExpedition, canStartExpedition, type ExpeditionReport, finishExpedition, startExpedition, tickExpedition,
} from "./expedition";
import { addMats, hasMats, type MatBag, type MatId, matName, takeMats } from "./materials";
import {
  FULL_PLAYS_PER_DAY, MINI_DEFS, RANK_REWARD, rankOf, REPEAT_REWARD, TIER_NAMES, TIER_REWARD, tierName,
} from "./minigames";
import {
  activePerk, addPetXp, canAdopt, EVOLVE_COST, EVOLVE_LEVEL, FOOD_BOND, FOOD_XP, isPetId, PET_BY_ID, PET_MAX_LEVEL, type PetId,
} from "./pets";
import { dayKey, newMiniRecord, POTION_IDS, type PotionId, type RuneId } from "./progress";
import {
  type QuestDef, questEvent, refreshBoard, rerollQuest, takeQuestReward, takeTrackReward,
} from "./quests";
import { grantReward, mergeReward, type Reward, scaleReward } from "./rewards";

export interface HavenHost {
  save: SaveData;
  toast(text: string, dur?: number): void;
  sfx(name: SfxName, vol?: number): void;
  /** Ghi save và cập nhật chỉ số / giao diện. */
  saved(): void;
}

export interface MiniResult {
  id: MiniId;
  tier: number;
  score: number;
  /** Hạng 0..4 của lượt này. */
  rank: number;
  best: number;
  newRecord: boolean;
  success: boolean;
  stats: MiniStat[];
  /** Tổng phần thưởng đã ghi vào save. */
  reward: Reward;
  /** Lượt này có còn nằm trong số lượt thưởng đầy đủ của ngày không. */
  full: boolean;
  fullLeft: number;
  /** Độ khó vừa mở khoá, nếu có. */
  unlockedTier: number | null;
  /** Dòng tiêu đề phụ: chất lượng rèn, tên thuốc... */
  headline: string | null;
  notes: string[];
  newFish: string[];
  newRelics: string[];
  questsDone: string[];
  levelUps: number;
  petLevelUps: number;
  /** Kết thúc sớm từ bảng tạm dừng. */
  early: boolean;
}

export interface StartCheck {
  ok: boolean;
  reason?: string;
  mats?: MatBag;
  gold?: number;
}

const NO_TIER: MiniId[] = ["forge", "alchemy"];

/** Sự kiện mini game phát cho Bảng Phiêu Lưu, kèm sự kiện chung của mọi lượt chơi. */
const PASSTHROUGH = new Set(["fish", "ore", "wood", "treasure", "slime", "bullseye", "parry", "dodge_wave", "rune_solve", "race", "race_win"]);

export class Haven {
  constructor(private host: HavenHost) {}

  get save() {
    return this.host.save;
  }

  get h() {
    return this.host.save.haven;
  }

  /* ------------------------------ mini game ------------------------------ */

  record(id: MiniId) {
    return this.h.minis[id] ?? newMiniRecord();
  }

  hasTiers(id: MiniId) {
    return !NO_TIER.includes(id);
  }

  tierUnlocked(id: MiniId, tier: number) {
    if (tier <= 0) return true;
    if (!this.hasTiers(id)) return false;
    return this.record(id).rank[tier - 1] >= 2;
  }

  /** Độ khó cao nhất đã mở. */
  topTier(id: MiniId) {
    let t = 0;
    while (t < 2 && this.tierUnlocked(id, t + 1)) t++;
    return t;
  }

  private rollDay(now: number) {
    const day = dayKey(now);
    if (this.h.daily.day !== day) this.h.daily = { day, plays: {} };
  }

  playsToday(id: MiniId, now = Date.now()) {
    return this.h.daily.day === dayKey(now) ? this.h.daily.plays[id] ?? 0 : 0;
  }

  fullLeft(id: MiniId, now = Date.now()) {
    return Math.max(0, FULL_PLAYS_PER_DAY - this.playsToday(id, now));
  }

  forgeLevel() {
    return craftLevel(this.h.craft.forgeXp);
  }

  alchemyLevel() {
    return craftLevel(this.h.craft.alchemyXp);
  }

  /** Thưởng ước tính ở một hạng, để hiện trước khi chơi. */
  previewReward(id: MiniId, tier: number, rank = 2): Reward {
    const def = MINI_DEFS[id];
    const r = scaleReward({ ...def.base }, RANK_REWARD[rank] * TIER_REWARD[tier]);
    for (const b of def.bonus ?? []) if (rank >= b.minRank) mergeReward(r, { mats: b.mats });
    return r;
  }

  /** Kiểm tra điều kiện và chi phí của một lượt chơi mà KHÔNG trừ gì cả. */
  checkStart(id: MiniId, tier: number, options: MiniOptions): StartCheck {
    if (!this.tierUnlocked(id, tier)) return { ok: false, reason: `Cần đạt hạng Bạc ở độ khó ${tierName(id, tier - 1)}` };
    let mats: MatBag = {};
    let gold = 0;
    if (id === "fishing") {
      const bait = BAIT_BY_ID[String(options.bait ?? "worm")];
      if (!bait) return { ok: false, reason: "Chưa chọn mồi" };
      mats = bait.cost;
    } else if (id === "forge") {
      const rec = FORGE_BY_ID[String(options.recipe ?? "")];
      if (!rec) return { ok: false, reason: "Chưa chọn công thức" };
      if (this.forgeLevel().level < rec.level) return { ok: false, reason: `Cần Tay Nghề Rèn cấp ${rec.level}` };
      mats = rec.mats;
      gold = rec.gold;
    } else if (id === "alchemy") {
      const exp = options.experiment;
      if (Array.isArray(exp)) {
        if (exp.length !== 3) return { ok: false, reason: "Chọn đủ ba nguyên liệu để thử nghiệm" };
        for (const m of exp) mats[m as MatId] = (mats[m as MatId] ?? 0) + 1;
      } else {
        const rec = BREW_BY_ID[String(options.recipe ?? "")];
        if (!rec || !this.h.recipes.includes(rec.id)) return { ok: false, reason: "Chưa biết công thức này" };
        mats = brewCost(rec);
      }
    } else if (id === "petrace") {
      const pet = String(options.pet ?? this.h.pets.active ?? "");
      if (!this.h.pets.owned[pet]) return { ok: false, reason: "Chưa chọn thú cưng" };
    }
    if (!hasMats(this.h.mats, mats)) return { ok: false, reason: "Không đủ nguyên liệu", mats, gold };
    if (this.save.gold < gold) return { ok: false, reason: "Không đủ vàng", mats, gold };
    return { ok: true, mats, gold };
  }

  /**
   * Bắt đầu một lượt: trừ chi phí. Với chế tác, phần đã trừ được ghi vào
   * `pending` và lưu ngay, để nếu game bị tắt giữa chừng thì lần tải sau hoàn lại.
   */
  begin(id: MiniId, tier: number, options: MiniOptions): StartCheck {
    const chk = this.checkStart(id, tier, options);
    if (!chk.ok) return chk;
    const mats = chk.mats ?? {};
    const gold = chk.gold ?? 0;
    if (!takeMats(this.h.mats, mats)) return { ok: false, reason: "Không đủ nguyên liệu" };
    this.save.gold -= gold;
    if (id === "forge" || id === "alchemy") this.h.pending = { kind: id, mats: { ...mats }, gold };
    if (Object.keys(mats).length || gold) this.host.saved();
    return chk;
  }

  /** Huỷ một lượt chế tác chưa có kết quả: trả lại đúng những gì đã trừ. */
  refundPending() {
    const p = this.h.pending;
    if (!p) return false;
    addMats(this.h.mats, p.mats);
    this.save.gold += p.gold;
    this.h.pending = null;
    this.host.saved();
    return true;
  }

  /**
   * Chốt một lượt chơi: tính hạng, phần thưởng, cập nhật kỷ lục / sưu tập /
   * nhiệm vụ rồi ghi save. Mỗi lượt chỉ được gọi một lần (MiniHost bảo đảm).
   */
  settle(id: MiniId, tier: number, options: MiniOptions, out: MiniOutcome, early: boolean, now = Date.now()): MiniResult {
    const save = this.save;
    const h = this.h;
    const def = MINI_DEFS[id];
    this.rollDay(now);
    const score = Math.max(0, Math.round(out.score));
    const rank = rankOf(id, tier, score);
    const rec = (h.minis[id] ??= newMiniRecord());
    const played = h.daily.plays[id] ?? 0;
    const full = played < FULL_PLAYS_PER_DAY;
    const firstToday = played === 0;
    const prevBest = rec.best[tier] ?? 0;
    const prevRank = rec.rank[tier] ?? 0;
    const notes: string[] = [];
    let headline: string | null = null;

    // Lượt trắng tay (0 điểm ở trò không phải chế tác): không có thưởng nền, không tính
    // vào số lượt trong ngày và không tính nhiệm vụ, để bấm vào rồi thoát ngay không sinh lời.
    const blank = score <= 0 && id !== "forge" && id !== "alchemy";

    // ---- phần thưởng nền theo hạng và độ khó
    const k = blank ? 0 : RANK_REWARD[rank] * TIER_REWARD[tier] * (full ? 1 : REPEAT_REWARD);
    const reward = scaleReward({ ...def.base }, k);
    if (full && !blank) for (const b of def.bonus ?? []) if (rank >= b.minRank) mergeReward(reward, { mats: b.mats });
    // ---- thứ thu được trực tiếp trong lúc chơi (cá, quặng, gỗ, vàng kho báu)
    const lootK = full ? 1 : 0.5;
    if (out.loot) {
      const loot: MatBag = {};
      for (const m of Object.keys(out.loot) as MatId[]) {
        const n = Math.floor((out.loot[m] ?? 0) * lootK);
        if (n > 0) loot[m] = n;
      }
      mergeReward(reward, { mats: loot });
    }
    if (out.gold) reward.gold = (reward.gold ?? 0) + Math.round(out.gold * lootK);
    // ---- lần đầu đạt một hạng mới
    if (rank > prevRank) {
      let bonus = 0;
      for (let r = prevRank + 1; r <= rank; r++) bonus += 25 * r;
      reward.gold = (reward.gold ?? 0) + Math.round(bonus * TIER_REWARD[tier]);
      reward.advXp = (reward.advXp ?? 0) + 10 * (rank - prevRank);
      notes.push("Thưởng lần đầu đạt hạng mới");
    }

    // ---- kết quả riêng của từng trò
    const newFish: string[] = [];
    const newRelics: string[] = [];
    const events = [...(out.events ?? [])];
    const detail = out.detail ?? {};
    if (id === "fishing") {
      const catches = (detail.catches as { id: string; size: number }[] | undefined) ?? [];
      for (const c of catches) {
        if (!FISH_BY_ID[c.id]) continue;
        const e = h.fish[c.id];
        if (!e) {
          h.fish[c.id] = { n: 1, best: c.size };
          newFish.push(c.id);
        } else {
          e.n += 1;
          e.best = Math.max(e.best, c.size);
        }
      }
    } else if (id === "dig") {
      const n = Math.max(0, Math.floor(Number(detail.relics) || 0));
      const rng = new Rng((now ^ (score * 2654435761)) >>> 0 || 1);
      for (let i = 0; i < n; i++) {
        const left = RELICS.filter((r) => !h.relics.includes(r.id));
        if (!left.length) {
          reward.gold = (reward.gold ?? 0) + 120;
          notes.push("Cổ vật trùng đã được đổi thành 120 vàng");
          continue;
        }
        const r = rng.pick(left);
        h.relics.push(r.id);
        newRelics.push(r.id);
      }
    } else if (id === "forge") {
      const made = this.finishForge(FORGE_BY_ID[String(options.recipe ?? "")], score, reward, now);
      headline = made.headline;
      notes.push(...made.notes);
      events.push({ type: "forge" }, { type: "craft" });
    } else if (id === "alchemy") {
      const made = this.finishBrew(options, score, reward);
      headline = made.headline;
      notes.push(...made.notes);
      events.push({ type: "brew" }, { type: "craft" });
    } else if (id === "petrace") {
      const place = Math.max(1, Math.floor(Number(detail.place) || 4));
      const time = Number(detail.time) || 0;
      const track = String(detail.track ?? `track${tier}`);
      if (out.success && time > 0 && (!h.pets.raceBest[track] || time < h.pets.raceBest[track])) {
        h.pets.raceBest[track] = time;
        notes.push("Thời gian tốt nhất mới trên đường đua này");
      }
      if (place === 1) h.pets.raceWins += 1;
      reward.petXp = (reward.petXp ?? 0) + Math.round((18 + rank * 8) * TIER_REWARD[tier] * (full ? 1 : 0.5));
      const pid = String(options.pet ?? h.pets.active ?? "");
      if (h.pets.owned[pid]) h.pets.owned[pid].bond = Math.min(100, h.pets.owned[pid].bond + (place <= 3 ? 3 : 1));
    }

    // ---- đặc quyền của thú đang dẫn theo và cổ vật trưng bày
    const goldPct = activePerk(h, "miniGold") + h.relics.length * RELIC_GOLD_PCT;
    if (reward.gold) reward.gold = Math.round(reward.gold * (1 + goldPct / 100));
    if (reward.xp) reward.xp = Math.round(reward.xp * (1 + activePerk(h, "miniXp") / 100));
    if (reward.advXp) reward.advXp = Math.round(reward.advXp * (1 + activePerk(h, "advXp") / 100));
    if (reward.petXp) reward.petXp = Math.round(reward.petXp * (1 + activePerk(h, "petXp") / 100));

    // ---- kỷ lục
    if (!blank) {
      rec.plays += 1;
      h.daily.plays[id] = played + 1;
    }
    rec.best[tier] = Math.max(prevBest, score);
    rec.rank[tier] = Math.max(prevRank, rank);
    let unlockedTier: number | null = null;
    if (this.hasTiers(id) && tier < 2 && prevRank < 2 && rank >= 2) {
      unlockedTier = tier + 1;
      notes.push(`Đã mở độ khó ${tierName(id, tier + 1)}`);
    }
    if (blank) notes.push("Chưa ghi được điểm nào: lượt này không tính vào hôm nay và không có thưởng.");
    else if (!full) notes.push(`Đã hết ${FULL_PLAYS_PER_DAY} lượt thưởng đầy đủ hôm nay: thưởng còn ${Math.round(REPEAT_REWARD * 100)}%`);

    // ---- thú cưng thi đấu nhận kinh nghiệm thay cho thú đang dẫn theo
    let petLevelUps = 0;
    if (id === "petrace" && reward.petXp) {
      const pid = String(options.pet ?? "");
      if (h.pets.owned[pid] && pid !== h.pets.active) {
        petLevelUps = addPetXp(h.pets.owned[pid], reward.petXp);
        delete reward.petXp;
      }
    }

    // ---- ghi thưởng (đúng một lần) và nhiệm vụ
    const worn = equippedItems(save.inventory, save.equipped);
    const info = grantReward(save, reward, weaponKindOf(worn));
    petLevelUps += info.petLevelUps;
    const done: QuestDef[] = [];
    refreshBoard(save, now);
    for (const ev of events) if (PASSTHROUGH.has(ev.type) || ev.type === "forge" || ev.type === "brew" || ev.type === "craft") done.push(...questEvent(save, ev.type, ev.n ?? 1));
    if (!blank) done.push(...questEvent(save, "mini_play"));
    if (firstToday && !blank) done.push(...questEvent(save, "mini_new_today"));
    if (rank >= 2) done.push(...questEvent(save, "mini_silver"));
    if (rank >= 3) done.push(...questEvent(save, "mini_gold"));
    h.pending = null;
    this.host.saved();

    return {
      id, tier, score, rank, best: rec.best[tier], newRecord: score > prevBest && prevBest > 0, success: out.success,
      stats: out.stats, reward, full, fullLeft: Math.max(0, FULL_PLAYS_PER_DAY - played - (blank ? 0 : 1)), unlockedTier, headline, notes,
      newFish, newRelics, questsDone: [...new Set(done.map((q) => q.text))], levelUps: info.levelUps, petLevelUps, early,
    };
  }

  /** Cấp đồ của trang bị rèn: ngang với đồ rơi ở tiến trình hiện tại của người chơi. */
  forgeIlvl() {
    const s = this.save;
    return Math.max(1, 1 + Math.floor(s.records.bestWave / 2) + s.difficultyUnlocked * 8);
  }

  private finishForge(rec: ForgeRecipe | undefined, accuracy: number, reward: Reward, now: number) {
    const notes: string[] = [];
    if (!rec) return { headline: null as string | null, notes };
    const q = forgeQuality(accuracy) as 0 | 1 | 2 | 3;
    this.h.craft.forgeXp += CRAFT_XP[q];
    const headline = `Chất lượng: ${FORGE_QUALITY[q]}`;
    if (rec.kind === "gear" && rec.target && rec.tier) {
      const rng = new Rng((now ^ 0x9e3779b9) >>> 0 || 1);
      const rarity: Rarity = rec.tier.rarity;
      let pool = ITEM_BASES.filter(
        (b) => b.slot === rec.target?.slot && (!rec.target.weaponType || b.weaponType === rec.target.weaponType) &&
          rarityIndex(b.minRarity) <= rarityIndex(rarity) && rarityIndex(b.maxRarity) >= rarityIndex(rarity),
      );
      if (!pool.length) pool = ITEM_BASES.filter((b) => b.slot === rec.target?.slot && (!rec.target.weaponType || b.weaponType === rec.target.weaponType));
      const base = rng.pick(pool);
      const lo = rarityIndex(base.minRarity);
      const hi = rarityIndex(base.maxRarity);
      const item = createItem(base.id, ["common", "uncommon", "rare", "epic", "legendary", "mythic"][Math.max(lo, Math.min(hi, rarityIndex(rarity)))] as Rarity, this.forgeIlvl() + q, rng, 1);
      reward.items = [...(reward.items ?? []), item];
      notes.push(q > 0 ? `${itemName(item)} (+${q} cấp đồ nhờ tay nghề)` : itemName(item));
    } else if (rec.kind === "stone" || rec.kind === "dust") {
      mergeReward(reward, { mats: { enh_stone: stonesFor(rec.kind, q) } });
    }
    return { headline, notes };
  }

  private finishBrew(options: MiniOptions, accuracy: number, reward: Reward) {
    const notes: string[] = [];
    const exp = Array.isArray(options.experiment) ? (options.experiment as MatId[]) : null;
    const rec = exp ? matchExperiment(exp) : BREW_BY_ID[String(options.recipe ?? "")];
    const q: Quality = brewQuality(accuracy);
    this.h.craft.alchemyXp += [5, 10, 20, 35][q + 1];
    if (!rec) {
      notes.push("Ba nguyên liệu này không kết hợp được thành gì. Thử tổ hợp khác theo gợi ý trong Sổ Công Thức.");
      return { headline: "Hỗn hợp vô dụng", notes };
    }
    if (exp && !this.h.recipes.includes(rec.id)) {
      this.h.recipes.push(rec.id);
      notes.push(`Khám phá công thức mới: ${rec.name}!`);
    }
    if (q < 0) {
      notes.push("Mẻ thuốc bị hỏng, nguyên liệu đã mất.");
      return { headline: "Mẻ thuốc hỏng", notes };
    }
    const n = rec.yield[q as 0 | 1 | 2];
    if (rec.potion) mergeReward(reward, { potions: { [rec.potion]: n } });
    else if (rec.mat) mergeReward(reward, { mats: { [rec.mat]: n } });
    return { headline: `${rec.name} ×${n} · ${BREW_QUALITY[q]}`, notes };
  }

  /* ------------------------------- chế tác ------------------------------- */

  /** Số Đá Cường Hoá cần để cường hoá thay cho vàng + Mảnh Rift. */
  stoneCost(item: Item) {
    return 1 + Math.floor(item.enh / 3) + (rarityIndex(item.rarity) >= 3 ? 1 : 0);
  }

  enhanceWithStone(uid: string) {
    const it = this.save.inventory.find((i) => i.uid === uid);
    if (!it || !canEnhance(it)) return false;
    const need = this.stoneCost(it);
    if (!takeMats(this.h.mats, { enh_stone: need })) {
      this.host.toast("Không đủ Đá Cường Hoá");
      return false;
    }
    it.enh += 1;
    this.host.sfx("upgrade");
    this.host.toast(`${itemName(it)} — cường hoá bằng đá thành công!`, 2);
    this.host.saved();
    return true;
  }

  toggleCarry(p: PotionId) {
    this.h.carry[p] = !this.h.carry[p];
    this.host.sfx("ui");
    this.host.saved();
  }

  /** Đầu run: uống các bình thuốc đang chọn mang theo. Trả về tên các bình đã dùng. */
  applyPotions(run: RunState) {
    const used: string[] = [];
    for (const p of POTION_IDS) {
      if (!this.h.carry[p] || (this.h.potions[p] ?? 0) <= 0) continue;
      this.h.potions[p] -= 1;
      used.push(POTION_INFO[p].name);
      if (p === "hp") {
        run.potions += 1;
        run.maxPotions += 1;
      } else if (p === "atk") run.mods.dmgPct += 12;
      else if (p === "def") run.mods.defFlat += 18;
      else run.mods.goldPct += 25;
    }
    return used;
  }

  engrave(id: RuneId) {
    const lv = this.h.runes[id] ?? 0;
    const cost = runeCost(id, lv);
    if (!cost) return false;
    if (this.save.gold < cost.gold || !hasMats(this.h.mats, cost.mats)) {
      this.host.toast("Chưa đủ nguyên liệu để khắc ấn này");
      return false;
    }
    takeMats(this.h.mats, cost.mats);
    this.save.gold -= cost.gold;
    this.h.runes[id] = Math.min(RUNE_MAX, lv + 1);
    this.host.sfx("upgrade");
    this.host.toast(`${RUNE_BY_ID[id].name} lên cấp ${lv + 1}: ${RUNE_BY_ID[id].effect(lv + 1)}`, 2.4);
    this.host.saved();
    return true;
  }

  /* ------------------------------- thú cưng ------------------------------ */

  feedPet(id: string) {
    const st = this.h.pets.owned[id];
    if (!st || !isPetId(id)) return false;
    if (st.lv >= PET_MAX_LEVEL && st.bond >= 100) {
      this.host.toast(`${PET_BY_ID[id].name} đã no căng rồi`);
      return false;
    }
    if (!takeMats(this.h.mats, { pet_food: 1 })) {
      this.host.toast("Hết Bánh Thú Cưng. Pha thêm ở Vạc Giả Kim nhé");
      return false;
    }
    const ups = addPetXp(st, Math.round(FOOD_XP * (1 + activePerk(this.h, "petXp") / 100)));
    st.bond = Math.min(100, st.bond + FOOD_BOND);
    this.host.sfx(ups ? "upgrade" : "pickup");
    if (ups) this.host.toast(`${PET_BY_ID[id].name} lên cấp ${st.lv}!`, 2);
    refreshBoard(this.save, Date.now());
    this.announce(questEvent(this.save, "pet_feed"));
    this.host.saved();
    return true;
  }

  evolvePet(id: string) {
    const st = this.h.pets.owned[id];
    if (!st || !isPetId(id) || st.evolved) return false;
    if (st.lv < EVOLVE_LEVEL) {
      this.host.toast(`Cần cấp ${EVOLVE_LEVEL} để tiến hoá`);
      return false;
    }
    if (!takeMats(this.h.mats, EVOLVE_COST)) {
      this.host.toast("Thiếu Tinh Chất Nguyên Tố hoặc Tinh Chất Thiên Nhiên");
      return false;
    }
    st.evolved = true;
    this.host.sfx("victory");
    this.host.toast(`${PET_BY_ID[id].name} tiến hoá thành ${PET_BY_ID[id].evolvedName}!`, 3);
    this.host.saved();
    return true;
  }

  adoptPet(id: PetId) {
    if (!canAdopt(this.h, id)) {
      this.host.toast("Chưa đủ điều kiện nhận nuôi");
      return false;
    }
    const def = PET_BY_ID[id];
    takeMats(this.h.mats, { race_token: def.cost });
    this.h.pets.owned[id] = { lv: 1, xp: 0, bond: 0, evolved: false };
    this.host.sfx("victory");
    this.host.toast(`${def.name} (${def.species}) đã về chuồng!`, 3);
    this.host.saved();
    return true;
  }

  setActivePet(id: string | null) {
    if (id !== null && !this.h.pets.owned[id]) return;
    this.h.pets.active = id;
    this.host.sfx("ui");
    this.host.saved();
  }

  /* ---------------------------- bảng phiêu lưu ---------------------------- */

  private announce(done: QuestDef[]) {
    for (const q of done) this.host.toast(`Nhiệm vụ hoàn thành: ${q.text}`, 3);
    if (done.length) this.host.sfx("loot");
  }

  private give(r: Reward) {
    const worn = equippedItems(this.save.inventory, this.save.equipped);
    return grantReward(this.save, r, weaponKindOf(worn));
  }

  claimQuest(id: string) {
    const r = takeQuestReward(this.save, id);
    if (!r) return null;
    const got: Reward = { ...r, mats: r.mats ? { ...r.mats } : undefined };
    if (got.advXp) got.advXp = Math.round(got.advXp * (1 + activePerk(this.h, "advXp") / 100));
    this.give(got);
    this.host.sfx("coin");
    this.host.saved();
    return got;
  }

  rerollQuest(id: string) {
    const ok = rerollQuest(this.save, id, Date.now());
    if (!ok) this.host.toast("Không đổi được nhiệm vụ này");
    else this.host.sfx("ui");
    this.host.saved();
    return ok;
  }

  claimTrack() {
    const t = takeTrackReward(this.save);
    if (!t) return null;
    this.give(t.reward);
    this.host.sfx("loot");
    this.host.saved();
    return t;
  }

  /** Run kết thúc: báo tiến độ nhiệm vụ Rift. */
  onRunEnd(run: { waves: number; kills: number; bossKills: number; victory: boolean }) {
    refreshBoard(this.save, Date.now());
    const done = [
      ...questEvent(this.save, "run_wave", run.waves),
      ...questEvent(this.save, "run_kill", run.kills),
      ...questEvent(this.save, "run_boss", run.bossKills),
      ...(run.victory ? questEvent(this.save, "run_win") : []),
    ];
    return done.map((q) => q.text);
  }

  /* -------------------------------- thám hiểm ----------------------------- */

  startExpedition(zone: string, pet: string | null) {
    const chk = canStartExpedition(this.save, zone);
    if (!chk.ok) {
      this.host.toast(chk.reason ?? "Chưa thể xuất phát");
      return false;
    }
    const now = Date.now();
    startExpedition(this.save, zone, pet, now, (Math.random() * 0x7fffffff) | 0);
    this.host.sfx("waveStart");
    this.host.saved();
    return true;
  }

  claimExpedition(): ExpeditionReport | null {
    const now = Date.now();
    tickExpedition(this.save, now);
    const rep = finishExpedition(this.save, now);
    if (!rep) return null;
    // thú đi cùng nhận kinh nghiệm, không phải thú đang dẫn theo
    const petXp = rep.reward.petXp ?? 0;
    const r: Reward = { ...rep.reward, petXp: 0 };
    if (rep.pet && this.h.pets.owned[rep.pet]) {
      addPetXp(this.h.pets.owned[rep.pet], petXp);
      this.h.pets.owned[rep.pet].bond = Math.min(100, this.h.pets.owned[rep.pet].bond + 2);
    }
    this.give(r);
    refreshBoard(this.save, now);
    this.announce(questEvent(this.save, "expedition"));
    this.host.sfx("loot");
    this.host.saved();
    return { ...rep, reward: { ...r, petXp } };
  }

  cancelExpedition() {
    if (!cancelExpedition(this.save)) return false;
    this.host.sfx("ui");
    this.host.toast("Đã gọi đoàn thám hiểm về. Đồ tiếp tế được trả lại.");
    this.host.saved();
    return true;
  }

  /**
   * Gọi định kỳ ở Hub: phát nhiệm vụ ngày/tuần mới và theo dõi đồng hồ thám hiểm.
   * Trả true nếu save thay đổi (cần ghi lại).
   */
  tick(now = Date.now()) {
    const tampered = tickExpedition(this.save, now);
    if (tampered) this.host.toast("Đồng hồ hệ thống vừa lùi lại. Thời gian thám hiểm được giữ nguyên.", 4);
    const changed = refreshBoard(this.save, now);
    return changed || tampered;
  }
}

export { RARITY_INFO, TIER_NAMES, matName };
