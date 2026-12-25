/**
 * Run Build (GDD 6.1 + 10.1): trạng thái tạm thời của một lượt vượt dungeon.
 * Mọi thứ ở đây reset sau khi run kết thúc, trừ vàng / mảnh / loot / XP được
 * chuyển vào save ở màn kết quả.
 */

import { Rng } from "../core/rng";
import type { Item } from "../data/equipment";
import {
  emptyMods,
  type RunMods,
  tierWeights,
  type UpgradeDef,
  type UpgradeTier,
  UPGRADES,
} from "../data/upgrades";
import type { WeaponKind } from "../render/chibi";

export interface RunState {
  seed: number;
  rng: Rng;
  difficulty: number;
  weapon: WeaponKind;
  wave: number;
  wavesCleared: number;
  mods: RunMods;
  picks: { id: string; stacks: number }[];
  gold: number;
  shards: number;
  loot: Item[];
  xp: number;
  masteryXp: number;
  kills: number;
  eliteKills: number;
  bossKills: number;
  damageDealt: number;
  damageTaken: number;
  hitsTaken: number;
  bestHit: number;
  time: number;
  potions: number;
  maxPotions: number;
  rerolls: number;
  phoenixUsed: boolean;
  victory: boolean;
  dead: boolean;
}

export function newRun(seed: number, difficulty: number, weapon: WeaponKind): RunState {
  return {
    seed,
    rng: new Rng(seed),
    difficulty,
    weapon,
    wave: 0,
    wavesCleared: 0,
    mods: emptyMods(),
    picks: [],
    gold: 0,
    shards: 0,
    loot: [],
    xp: 0,
    masteryXp: 0,
    kills: 0,
    eliteKills: 0,
    bossKills: 0,
    damageDealt: 0,
    damageTaken: 0,
    hitsTaken: 0,
    bestHit: 0,
    time: 0,
    potions: 2,
    maxPotions: 2,
    rerolls: 1,
    phoenixUsed: false,
    victory: false,
    dead: false,
  };
}

export const stacksOf = (run: RunState, id: string) =>
  run.picks.find((p) => p.id === id)?.stacks ?? 0;

/** Nâng cấp có đủ điều kiện xuất hiện không (GDD 6.2: điều kiện, weapon compatibility, stacking). */
export function upgradeEligible(run: RunState, u: UpgradeDef, wave: number) {
  if (stacksOf(run, u.id) >= u.max) return false;
  if (u.weapons && !u.weapons.includes(run.weapon)) return false;
  if (u.minWave && wave < u.minWave) return false;
  if (u.requiresAny && !u.requiresAny.some((k) => run.mods[k] > 0)) return false;
  return true;
}

/** Chọn `count` nâng cấp khác nhau cho màn chọn sau wave. */
export function rollUpgradeChoices(run: RunState, wave: number, bossReward: boolean, count = 3): UpgradeDef[] {
  const weights = tierWeights(wave, bossReward);
  const pool = UPGRADES.filter((u) => upgradeEligible(run, u, wave));
  const out: UpgradeDef[] = [];
  const tiers: UpgradeTier[] = [1, 2, 3, 4];
  while (out.length < count && pool.length) {
    const available = tiers.filter((t) => pool.some((u) => u.tier === t));
    const tier = run.rng.weighted(available, (t) => weights[t]);
    const cands = pool.filter((u) => u.tier === tier);
    // Ưu tiên nhẹ các nâng cấp cùng "nhánh" với build hiện tại để dễ ra synergy.
    const pick = run.rng.weighted(cands, (u) => {
      const owned = stacksOf(run, u.id) > 0 ? 1.5 : 1;
      const synergy = u.requiresAny ? 2.2 : 1;
      return owned * synergy;
    });
    out.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return out.sort((a, b) => a.tier - b.tier);
}

export function applyUpgrade(run: RunState, u: UpgradeDef) {
  const existing = run.picks.find((p) => p.id === u.id);
  if (existing) existing.stacks += 1;
  else run.picks.push({ id: u.id, stacks: 1 });
  for (const k of Object.keys(u.mods) as (keyof RunMods)[]) {
    run.mods[k] += u.mods[k] ?? 0;
  }
  if (u.mods.potionBonus) {
    run.maxPotions += 1;
    run.potions += 1;
  }
}

/** Item level của đồ rơi theo wave và độ khó. */
export const lootIlvl = (wave: number, difficulty: number) =>
  1 + Math.floor(wave / 2) + difficulty * 8;
