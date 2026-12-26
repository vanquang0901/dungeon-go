/**
 * RewardManager: một kiểu phần thưởng duy nhất cho mini game, nhiệm vụ, thám
 * hiểm và cột mốc; một hàm duy nhất ghi nó vào save. Không nơi nào khác được tự
 * cộng vàng hay nguyên liệu, nên việc "thưởng đúng một lần" chỉ cần kiểm ở đây.
 */

import { addXp, INVENTORY_CAP, type SaveData } from "../core/save";
import type { Item } from "../data/equipment";
import { itemPower, salvageValue } from "../game/items";
import type { WeaponKind } from "../render/chibi";
import { addMats, type MatBag, type MatId } from "./materials";
import { addPetXp, isPetId } from "./pets";
import type { PotionId } from "./progress";

export interface Reward {
  gold?: number;
  shards?: number;
  /** Kinh nghiệm nhân vật. */
  xp?: number;
  /** Điểm Phiêu Lưu cho Reward Track. */
  advXp?: number;
  mats?: MatBag;
  /** Kinh nghiệm thuần thục vũ khí; `masteryKind` bỏ trống = vũ khí đang cầm. */
  mastery?: number;
  masteryKind?: WeaponKind;
  /** Kinh nghiệm cho thú cưng đang dẫn theo. */
  petXp?: number;
  potions?: Partial<Record<PotionId, number>>;
  items?: Item[];
}

export function scaleReward(r: Reward, k: number): Reward {
  const out: Reward = {};
  if (r.gold) out.gold = Math.round(r.gold * k);
  if (r.shards) out.shards = Math.round(r.shards * k);
  if (r.xp) out.xp = Math.round(r.xp * k);
  if (r.advXp) out.advXp = Math.round(r.advXp * k);
  if (r.mastery) out.mastery = Math.round(r.mastery * k);
  if (r.masteryKind) out.masteryKind = r.masteryKind;
  if (r.petXp) out.petXp = Math.round(r.petXp * k);
  if (r.mats) {
    out.mats = {};
    for (const m of Object.keys(r.mats) as MatId[]) {
      // nguyên liệu lẻ: làm tròn xuống nhưng không để phần thưởng nền biến mất hẳn khi k ≥ 0.5
      const v = (r.mats[m] ?? 0) * k;
      const n = v >= 1 ? Math.round(v) : v >= 0.5 ? 1 : 0;
      if (n > 0) out.mats[m] = n;
    }
  }
  if (r.potions) out.potions = { ...r.potions };
  if (r.items) out.items = [...r.items];
  return out;
}

/** Gộp `b` vào `a` (thay đổi `a`). */
export function mergeReward(a: Reward, b: Reward | undefined | null): Reward {
  if (!b) return a;
  a.gold = (a.gold ?? 0) + (b.gold ?? 0);
  a.shards = (a.shards ?? 0) + (b.shards ?? 0);
  a.xp = (a.xp ?? 0) + (b.xp ?? 0);
  a.advXp = (a.advXp ?? 0) + (b.advXp ?? 0);
  a.mastery = (a.mastery ?? 0) + (b.mastery ?? 0);
  a.petXp = (a.petXp ?? 0) + (b.petXp ?? 0);
  if (b.masteryKind) a.masteryKind = b.masteryKind;
  if (b.mats) a.mats = addMats(a.mats ?? {}, b.mats);
  if (b.potions) {
    a.potions = a.potions ?? {};
    for (const p of Object.keys(b.potions) as PotionId[]) a.potions[p] = (a.potions[p] ?? 0) + (b.potions[p] ?? 0);
  }
  if (b.items) a.items = [...(a.items ?? []), ...b.items];
  return a;
}

export interface GrantInfo {
  levelUps: number;
  petLevelUps: number;
  /** Trang bị bị tự phân giải vì túi đầy. */
  salvaged: number;
}

/**
 * Ghi phần thưởng vào save. Đây là điểm duy nhất thay đổi vàng / nguyên liệu /
 * túi đồ cho các hoạt động ở Hub.
 */
export function grantReward(save: SaveData, r: Reward, weaponInHand: WeaponKind): GrantInfo {
  const info: GrantInfo = { levelUps: 0, petLevelUps: 0, salvaged: 0 };
  const h = save.haven;
  if (r.gold) save.gold += Math.max(0, Math.round(r.gold));
  if (r.shards) save.shards += Math.max(0, Math.round(r.shards));
  if (r.xp) info.levelUps = addXp(save, r.xp);
  if (r.advXp) h.board.advXp += Math.max(0, Math.round(r.advXp));
  if (r.mats) addMats(h.mats, r.mats);
  if (r.mastery) {
    const kind = r.masteryKind ?? weaponInHand;
    save.mastery[kind] = (save.mastery[kind] ?? 0) + Math.max(0, Math.round(r.mastery));
  }
  if (r.petXp && h.pets.active && isPetId(h.pets.active) && h.pets.owned[h.pets.active]) {
    info.petLevelUps = addPetXp(h.pets.owned[h.pets.active], r.petXp);
  }
  if (r.potions) {
    for (const p of Object.keys(r.potions) as PotionId[]) h.potions[p] = Math.min(99, (h.potions[p] ?? 0) + (r.potions[p] ?? 0));
  }
  if (r.items?.length) {
    for (const it of r.items) {
      it.isNew = true;
      save.inventory.push(it);
    }
    // túi đầy: tự phân giải món yếu nhất chưa mặc, giống quy tắc sau một run
    if (save.inventory.length > INVENTORY_CAP) {
      const worn = new Set(Object.values(save.equipped));
      const keep = new Set(r.items.map((i) => i.uid));
      const cands = save.inventory.filter((i) => !worn.has(i.uid) && !keep.has(i.uid)).sort((a, b) => itemPower(a) - itemPower(b));
      while (save.inventory.length > INVENTORY_CAP && cands.length) {
        const it = cands.shift() as Item;
        const v = salvageValue(it);
        save.gold += v.gold;
        save.shards += v.shards;
        save.inventory.splice(save.inventory.indexOf(it), 1);
        info.salvaged++;
      }
    }
  }
  return info;
}

export const rewardIsEmpty = (r: Reward) =>
  !r.gold && !r.shards && !r.xp && !r.advXp && !r.mastery && !r.petXp && !r.items?.length &&
  !Object.keys(r.mats ?? {}).length && !Object.keys(r.potions ?? {}).length;
