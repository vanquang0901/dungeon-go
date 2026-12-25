/**
 * Domain trang bị: sinh loot, tính chỉ số món đồ, cường hóa, hợp nhất, phân giải.
 * Không phụ thuộc canvas hay DOM nên test được bằng Vitest.
 */

import { Rng } from "../core/rng";
import {
  AFFIX_POOL,
  ITEM_BASE_BY_ID,
  ITEM_BASES,
  type Item,
  type ItemBase,
  RARITIES,
  RARITY_INFO,
  type Rarity,
  rarityIndex,
  SETS,
  type Slot,
  SLOTS,
  STAT_INFO,
  type StatKey,
} from "../data/equipment";
import type { Outfit, WeaponKind } from "../render/chibi";

export type StatTotals = Partial<Record<StatKey, number>>;

let uidCounter = 0;
export function newUid() {
  uidCounter += 1;
  return `it_${Date.now().toString(36)}_${uidCounter.toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export const baseOf = (item: Item): ItemBase => ITEM_BASE_BY_ID[item.baseId];

/** Hệ số tăng theo item level; chỉ áp dụng cho chỉ số không phải phần trăm. */
export const ilvlScale = (ilvl: number) => 1 + 0.07 * (ilvl - 1);
export const starScale = (star: number) => 1 + 0.1 * (star - 1);
export const enhScale = (enh: number) => 1 + 0.07 * enh;

const round1 = (v: number) => Math.round(v * 10) / 10;

function scaled(item: Item, stat: StatKey, base: number) {
  const r = RARITY_INFO[item.rarity].mult;
  const lv = STAT_INFO[stat].pct ? 1 : ilvlScale(item.ilvl);
  return round1(base * r * lv * starScale(item.star) * enhScale(item.enh));
}

/** Toàn bộ chỉ số một món đồ cộng cho nhân vật. */
export function itemStats(item: Item): StatTotals {
  const base = baseOf(item);
  const out: StatTotals = {};
  out[base.main.stat] = scaled(item, base.main.stat, base.main.base);
  if (base.second) {
    out[base.second.stat] = (out[base.second.stat] ?? 0) + scaled(item, base.second.stat, base.second.base);
  }
  for (const a of item.affixes) out[a.stat] = round1((out[a.stat] ?? 0) + a.value);
  return out;
}

export function mainStatValue(item: Item) {
  const base = baseOf(item);
  return scaled(item, base.main.stat, base.main.base);
}

export function secondStatValue(item: Item) {
  const base = baseOf(item);
  return base.second ? scaled(item, base.second.stat, base.second.base) : 0;
}

/** Điểm sức mạnh tổng quát để so sánh nhanh hai món đồ. */
export function itemPower(item: Item) {
  const w: Partial<Record<StatKey, number>> = {
    atk: 10, hp: 1.1, def: 4, crit: 7, critDmg: 2.4, atkSpeed: 5, moveSpeed: 5, cdr: 6,
    lifesteal: 14, atkPct: 9, hpPct: 5, eliteDmg: 3, dodge: 8, dmgReduce: 10,
    pickup: 0.8, gold: 1.2, xp: 1.2, healBonus: 1.6,
  };
  let p = 0;
  const st = itemStats(item);
  for (const k of Object.keys(st) as StatKey[]) p += (st[k] ?? 0) * (w[k] ?? 1);
  return Math.round(p);
}

export function itemName(item: Item) {
  const base = baseOf(item);
  return item.enh > 0 ? `${base.name} +${item.enh}` : base.name;
}

export function createItem(baseId: string, rarity: Rarity, ilvl: number, rng: Rng, star = 1): Item {
  const base = ITEM_BASE_BY_ID[baseId];
  const info = RARITY_INFO[rarity];
  const affixes: Item["affixes"] = [];
  const used = new Set<StatKey>([base.main.stat]);
  if (base.second) used.add(base.second.stat);
  for (let i = 0; i < info.affixes; i++) {
    const pool = AFFIX_POOL.filter((a) => !used.has(a.stat));
    if (!pool.length) break;
    const a = rng.weighted(pool, (x) => x.weight);
    used.add(a.stat);
    const lv = STAT_INFO[a.stat].pct ? 1 : ilvlScale(ilvl);
    affixes.push({ stat: a.stat, value: round1(rng.range(a.min, a.max) * Math.sqrt(info.mult) * lv) });
  }
  return { uid: newUid(), baseId, rarity, star, ilvl: Math.max(1, Math.round(ilvl)), enh: 0, affixes, isNew: true };
}

const BASE_WEIGHT: Record<Rarity, number> = {
  common: 55, uncommon: 28, rare: 12, epic: 4, legendary: 0.9, mythic: 0.1,
};

/** Roll rarity. `luck` dương đẩy trọng số về phía hiếm hơn (boss, độ khó cao). */
export function rollRarity(rng: Rng, luck: number): Rarity {
  return rng.weighted(RARITIES, (r) => BASE_WEIGHT[r] * Math.pow(1.55, luck * rarityIndex(r) * 0.5));
}

export interface LootOpts {
  ilvl: number;
  luck: number;
  slot?: Slot;
  weaponType?: WeaponKind;
  minRarity?: Rarity;
}

export function rollLoot(rng: Rng, opts: LootOpts): Item {
  let rarity = rollRarity(rng, opts.luck);
  if (opts.minRarity && rarityIndex(rarity) < rarityIndex(opts.minRarity)) rarity = opts.minRarity;
  const slot = opts.slot ?? rng.pick(SLOTS);
  let pool = ITEM_BASES.filter(
    (b) =>
      b.slot === slot &&
      rarityIndex(b.minRarity) <= rarityIndex(rarity) &&
      rarityIndex(b.maxRarity) >= rarityIndex(rarity) &&
      (!opts.weaponType || b.weaponType === opts.weaponType),
  );
  if (!pool.length) pool = ITEM_BASES.filter((b) => b.slot === slot);
  const base = rng.pick(pool);
  // rarity phải nằm trong khoảng hợp lệ của mẫu đồ
  const lo = rarityIndex(base.minRarity);
  const hi = rarityIndex(base.maxRarity);
  rarity = RARITIES[Math.max(lo, Math.min(hi, rarityIndex(rarity)))];
  const starRoll = rng.next();
  const starBoost = 1 + opts.luck * 0.5;
  const star = starRoll < 0.015 * starBoost ? 3 : starRoll < 0.09 * starBoost ? 2 : 1;
  return createItem(base.id, rarity, opts.ilvl, rng, star);
}

/* ------------------------------ nâng cấp đồ ------------------------------ */

export function enhanceCost(item: Item) {
  const r = RARITY_INFO[item.rarity];
  const n = item.enh + 1;
  return {
    gold: Math.round(55 * Math.pow(n, 1.6) * r.mult * (1 + 0.05 * item.ilvl)),
    shards: Math.ceil(n * (1 + rarityIndex(item.rarity)) * 0.6),
  };
}

export const canEnhance = (item: Item) => item.enh < RARITY_INFO[item.rarity].maxEnh;

export function salvageValue(item: Item) {
  const r = RARITY_INFO[item.rarity];
  return {
    shards: Math.round(r.shards * (1 + item.enh * 0.5) * item.star),
    gold: Math.round(8 * r.mult * Math.sqrt(item.ilvl) * (1 + item.enh * 0.6)),
  };
}

export const MAX_STAR = 5;
export const fusionCost = (item: Item) => 120 * item.star * item.star;

/** Hợp nhất: tiêu hao một món cùng mẫu để tăng 1 sao. */
export function findFusionFodder(item: Item, inventory: Item[], equipped: Partial<Record<Slot, string>>) {
  if (item.star >= MAX_STAR) return null;
  const worn = new Set(Object.values(equipped));
  const cands = inventory.filter((i) => i.uid !== item.uid && i.baseId === item.baseId && !worn.has(i.uid));
  if (!cands.length) return null;
  cands.sort((a, b) => itemPower(a) - itemPower(b));
  return cands[0];
}

/* --------------------------- trang bị đang mặc --------------------------- */

export function equippedItems(inventory: Item[], equipped: Partial<Record<Slot, string>>) {
  const out: Partial<Record<Slot, Item>> = {};
  for (const slot of SLOTS) {
    const uid = equipped[slot];
    if (!uid) continue;
    const it = inventory.find((i) => i.uid === uid);
    if (it) out[slot] = it;
  }
  // Vũ khí hai tay khoá ô tay phụ: món tay phụ được cất đi, không cộng chỉ số (GDD 5.1).
  const main = out.mainHand ? baseOf(out.mainHand) : null;
  if (main?.twoHanded) delete out.offHand;
  return out;
}

export function setCounts(worn: Partial<Record<Slot, Item>>) {
  const counts: Record<string, number> = {};
  for (const slot of SLOTS) {
    const it = worn[slot];
    if (!it) continue;
    const sid = baseOf(it).setId;
    if (sid) counts[sid] = (counts[sid] ?? 0) + 1;
  }
  return counts;
}

export function equipTotals(worn: Partial<Record<Slot, Item>>): StatTotals {
  const total: StatTotals = {};
  const add = (st: StatTotals) => {
    for (const k of Object.keys(st) as StatKey[]) total[k] = (total[k] ?? 0) + (st[k] ?? 0);
  };
  for (const slot of SLOTS) {
    const it = worn[slot];
    if (it) add(itemStats(it));
  }
  const counts = setCounts(worn);
  for (const sid of Object.keys(counts)) {
    for (const b of SETS[sid].bonuses) if (counts[sid] >= b.pieces) add(b.stats);
  }
  return total;
}

/** Ghép look của từng món đang mặc thành Outfit cho rig nhân vật. */
export function outfitOf(worn: Partial<Record<Slot, Item>>): Outfit {
  const o: Outfit = {};
  for (const slot of SLOTS) {
    const it = worn[slot];
    if (!it) continue;
    const v = baseOf(it).visual;
    if (v.slot === "head") o.head = v.look;
    else if (v.slot === "armor") o.armor = v.look;
    else if (v.slot === "pants") o.pants = v.look;
    else if (v.slot === "gloves") o.gloves = v.look;
    else if (v.slot === "boots") o.boots = v.look;
    else if (v.slot === "mainHand") o.weapon = v.look;
    else o.offhand = v.look;
  }
  // Vũ khí hai tay không dùng được tay phụ.
  const main = worn.mainHand ? baseOf(worn.mainHand) : null;
  if (main?.twoHanded) o.offhand = null;
  return o;
}

export function canUseOffhand(worn: Partial<Record<Slot, Item>>) {
  const main = worn.mainHand ? baseOf(worn.mainHand) : null;
  return !main?.twoHanded;
}

export function weaponKindOf(worn: Partial<Record<Slot, Item>>): WeaponKind {
  const main = worn.mainHand ? baseOf(worn.mainHand) : null;
  return main?.weaponType ?? "sword";
}
