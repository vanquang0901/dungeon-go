/**
 * Tính chỉ số chiến đấu cuối cùng của nhân vật (GDD 9.2) từ ba nguồn:
 * cấp nhân vật + trang bị (vĩnh viễn) và RunMods (tạm thời trong run).
 */

import { masteryLevel, type SaveData } from "../core/save";
import type { RunMods } from "../data/upgrades";
import type { WeaponKind } from "../render/chibi";
import { activePerk } from "../meta/pets";
import { equippedItems, equipTotals, type StatTotals, weaponKindOf } from "./items";

export interface Stats {
  atk: number;
  /** Hệ số nhân sát thương cuối (nâng cấp run, thuần thục...). */
  dmgMult: number;
  maxHp: number;
  def: number;
  /** 0..1 */
  crit: number;
  /** Hệ số nhân khi chí mạng, ví dụ 1.5. */
  critDmg: number;
  atkSpeed: number;
  moveSpeed: number;
  /** 0..0.6: phần hồi chiêu được giảm. */
  cdr: number;
  /** 0..1 */
  lifesteal: number;
  pickup: number;
  goldMult: number;
  xpMult: number;
  healMult: number;
  eliteDmg: number;
  /** 0..0.6 */
  dodge: number;
  /** 0..0.7 */
  dmgReduce: number;
  dashCd: number;
  dashCharges: number;
  area: number;
  weapon: WeaponKind;
  masteryLevel: number;
}

export const BASE = {
  atk: 10,
  atkPerLevel: 0.6,
  hp: 110,
  hpPerLevel: 5,
  crit: 5,
  critDmg: 150,
  moveSpeed: 238,
  pickup: 115,
  dashCd: 1.15,
  masteryDmg: 0.03,
};

const g = (t: StatTotals, k: keyof StatTotals) => t[k] ?? 0;

export function computeStats(save: SaveData, mods: RunMods | null): Stats {
  const worn = equippedItems(save.inventory, save.equipped);
  const eq = equipTotals(worn);
  const weapon = weaponKindOf(worn);
  const mLv = masteryLevel(save.mastery[weapon] ?? 0).level;
  const m = mods;
  // Bia Cổ Ngữ và thú cưng ở Rift Haven: phần thưởng nhỏ, cố ý không tạo chênh lệch sức mạnh lớn.
  const ru = save.haven?.runes;
  const rune = (k: keyof NonNullable<typeof ru>) => Math.max(0, Math.min(5, ru?.[k] ?? 0));
  const petGold = save.haven ? activePerk(save.haven, "riftGold") : 0;
  const atk = (BASE.atk + (save.level - 1) * BASE.atkPerLevel + g(eq, "atk")) * (1 + g(eq, "atkPct") / 100);
  const maxHp =
    (BASE.hp + (save.level - 1) * BASE.hpPerLevel + g(eq, "hp") + (m?.hpFlat ?? 0)) *
    (1 + g(eq, "hpPct") / 100) *
    (1 + rune("vital") * 0.02) *
    (m?.glassCannon ? 0.7 : 1);
  return {
    atk,
    dmgMult: (1 + (m?.dmgPct ?? 0) / 100) * (1 + mLv * BASE.masteryDmg) * (1 + rune("might") * 0.01) * (m?.glassCannon ? 1.8 : 1),
    maxHp: Math.round(maxHp),
    def: g(eq, "def") + (m?.defFlat ?? 0),
    crit: Math.min(1, (BASE.crit + g(eq, "crit") + (m?.critPct ?? 0)) / 100),
    critDmg: (BASE.critDmg + g(eq, "critDmg") + (m?.critDmgPct ?? 0)) / 100,
    atkSpeed: 1 + (g(eq, "atkSpeed") + (m?.atkSpeedPct ?? 0)) / 100,
    moveSpeed: BASE.moveSpeed * (1 + (g(eq, "moveSpeed") + (m?.moveSpeedPct ?? 0)) / 100) * (1 + rune("swift") * 0.01),
    cdr: Math.min(0.6, (g(eq, "cdr") + (m?.cdrPct ?? 0)) / 100),
    lifesteal: (g(eq, "lifesteal") + (m?.lifestealPct ?? 0)) / 100,
    pickup: BASE.pickup * (1 + (g(eq, "pickup") + (m?.pickupPct ?? 0)) / 100),
    goldMult: (1 + (g(eq, "gold") + (m?.goldPct ?? 0) + rune("fortune") * 3 + petGold) / 100) * (m?.midas ? 2 : 1),
    xpMult: (1 + g(eq, "xp") / 100) * (1 + rune("wisdom") * 0.03),
    healMult: 1 + g(eq, "healBonus") / 100,
    eliteDmg: 1 + (g(eq, "eliteDmg") + (m?.eliteDmgPct ?? 0)) / 100,
    dodge: Math.min(0.6, g(eq, "dodge") / 100),
    dmgReduce: Math.min(0.7, (g(eq, "dmgReduce") + rune("guard")) / 100),
    dashCd: BASE.dashCd * (1 - Math.min(60, m?.dashCdPct ?? 0) / 100),
    dashCharges: 1 + (m?.extraDash ?? 0),
    area: 1 + (m?.areaPct ?? 0) / 100,
    weapon,
    masteryLevel: mLv,
  };
}

/** Sát thương nhận vào sau giáp. Giáp có lợi tức giảm dần. */
export const armorFactor = (def: number) => 100 / (100 + Math.max(0, def) * 1.2);

/** Điểm lực chiến hiển thị ở Hub. */
export function powerScore(s: Stats) {
  const offense = s.atk * s.dmgMult * (1 + s.crit * (s.critDmg - 1)) * s.atkSpeed;
  const defense = s.maxHp / armorFactor(s.def) / (1 - s.dmgReduce) / (1 - s.dodge * 0.5);
  return Math.round(offense * 8 + defense * 0.9);
}
