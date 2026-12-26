/**
 * Bảng Phiêu Lưu (Adventure Board): nhiệm vụ ngày, tuần và cột mốc, cùng Reward
 * Track theo điểm Phiêu Lưu. Tiến độ chỉ tăng qua `questEvent`, do gameplay thật
 * phát ra (bắt cá, bổ quặng, hạ quái...), không có nút nào tự cộng tiến độ.
 */

import { Rng } from "../core/rng";
import type { SaveData } from "../core/save";
import { FISH_BY_ID, FISH_RARITY, RUNE_MAX } from "./collections";
import { MINI_IDS } from "../mini/types";
import { dayKey, type QuestState, RUNE_IDS, seedOf, weekKey } from "./progress";
import type { Reward } from "./rewards";

export type QuestKind = "daily" | "weekly" | "milestone";
export type QuestCategory = "mini" | "dungeon" | "collection" | "craft" | "pet";

export const CATEGORY_NAME: Record<QuestCategory, string> = {
  mini: "Mini game", dungeon: "Rift", collection: "Sưu tập", craft: "Chế tác", pet: "Thú cưng",
};

export interface QuestDef {
  id: string;
  kind: QuestKind;
  category: QuestCategory;
  text: string;
  /** Sự kiện gameplay làm tăng tiến độ (ngày / tuần). */
  event?: string;
  /** Cột mốc: đo trực tiếp từ save thay vì đếm sự kiện. */
  measure?: (save: SaveData) => number;
  target: number;
  reward: Reward;
}

const d = (id: string, category: QuestCategory, text: string, event: string, target: number, reward: Reward): QuestDef =>
  ({ id, kind: "daily", category, text, event, target, reward: { advXp: 30, ...reward } });
const w = (id: string, category: QuestCategory, text: string, event: string, target: number, reward: Reward): QuestDef =>
  ({ id, kind: "weekly", category, text, event, target, reward: { advXp: 90, ...reward } });
const m = (id: string, category: QuestCategory, text: string, target: number, measure: (s: SaveData) => number, reward: Reward): QuestDef =>
  ({ id, kind: "milestone", category, text, measure, target, reward: { advXp: 60, ...reward } });

export const DAILY_POOL: QuestDef[] = [
  d("d_fish", "mini", "Câu được 5 con cá", "fish", 5, { gold: 80, mats: { herb: 2 } }),
  d("d_ore", "mini", "Khai thác 12 quặng", "ore", 12, { gold: 80, mats: { coal: 2 } }),
  d("d_wood", "mini", "Đốn 25 khúc gỗ", "wood", 25, { gold: 80, mats: { herb: 2 } }),
  d("d_treasure", "mini", "Tìm thấy 1 rương kho báu", "treasure", 1, { gold: 90, mats: { rune_fragment: 1 } }),
  d("d_slime", "mini", "Đập 40 slime", "slime", 40, { gold: 80, mats: { slime_essence: 2 } }),
  d("d_bullseye", "mini", "Bắn trúng 4 hồng tâm", "bullseye", 4, { gold: 90, mats: { combat_token: 1 } }),
  d("d_parry", "mini", "Đỡ Hoàn Hảo 4 đòn khi Luyện Kiếm", "parry", 4, { gold: 90, mats: { combat_token: 1 } }),
  d("d_dodge", "mini", "Vượt 6 đợt ở Đấu Trường Né Tránh", "dodge_wave", 6, { gold: 90, mats: { defense_crystal: 1 } }),
  d("d_forge", "craft", "Rèn 1 lần ở Lò Rèn", "forge", 1, { gold: 100, mats: { coal: 3 } }),
  d("d_brew", "craft", "Pha 1 mẻ ở Vạc Giả Kim", "brew", 1, { gold: 90, mats: { herb: 3 } }),
  d("d_rune", "craft", "Giải 1 bảng Cổ Ngữ", "rune_solve", 1, { gold: 90, mats: { rune_fragment: 1 } }),
  d("d_race", "pet", "Hoàn thành 1 cuộc đua thú", "race", 1, { gold: 80, mats: { pet_food: 2 } }),
  d("d_feed", "pet", "Cho thú cưng ăn 2 lần", "pet_feed", 2, { gold: 70, mats: { pet_food: 1 } }),
  d("d_variety", "mini", "Chơi 3 mini game khác nhau", "mini_new_today", 3, { gold: 120, mats: { refine_dust: 1 } }),
  d("d_silver", "mini", "Đạt hạng Bạc trở lên 2 lần", "mini_silver", 2, { gold: 110, mats: { refine_dust: 1 } }),
  d("d_waves", "dungeon", "Vượt 5 wave trong Rift", "run_wave", 5, { gold: 120, shards: 4 }),
  d("d_kills", "dungeon", "Hạ 60 quái trong Rift", "run_kill", 60, { gold: 110, shards: 3 }),
  d("d_boss", "dungeon", "Hạ 1 boss trong Rift", "run_boss", 1, { gold: 130, shards: 5 }),
];

export const WEEKLY_POOL: QuestDef[] = [
  w("w_plays", "mini", "Chơi 12 lượt mini game", "mini_play", 12, { gold: 400, mats: { enh_stone: 1 } }),
  w("w_gold", "mini", "Đạt hạng Vàng trở lên 3 lần", "mini_gold", 3, { gold: 450, mats: { forging_core: 1 } }),
  w("w_fish", "mini", "Câu được 20 con cá", "fish", 20, { gold: 350, mats: { pearl: 1 } }),
  w("w_craft", "craft", "Chế tác 5 lần (rèn hoặc pha chế)", "craft", 5, { gold: 400, mats: { diamond_shard: 1 } }),
  w("w_expedition", "collection", "Hoàn thành 2 chuyến Thám Hiểm", "expedition", 2, { gold: 350, mats: { enh_stone: 1 } }),
  w("w_racewin", "pet", "Về nhất 2 cuộc đua thú", "race_win", 2, { gold: 350, mats: { race_token: 3 } }),
  w("w_waves", "dungeon", "Vượt 30 wave trong Rift", "run_wave", 30, { gold: 500, shards: 15 }),
  w("w_win", "dungeon", "Khép Rift 1 lần", "run_win", 1, { gold: 600, shards: 20, mats: { enh_stone: 1 } }),
];

const distinctMinis = (s: SaveData) => MINI_IDS.filter((id) => (s.haven.minis[id]?.plays ?? 0) > 0).length;
const bestRankCount = (s: SaveData, rank: number) =>
  MINI_IDS.filter((id) => Math.max(0, ...(s.haven.minis[id]?.rank ?? [0])) >= rank).length;

export const MILESTONES: QuestDef[] = [
  m("m_first", "mini", "Người mới của Rift Haven: chơi mini game đầu tiên", 1, (s) => Math.min(1, distinctMinis(s)), { gold: 100, mats: { herb: 3, pet_food: 2 } }),
  m("m_all", "mini", "Thử đủ nghề: chơi cả 12 mini game", 12, distinctMinis, { gold: 600, mats: { enh_stone: 2 } }),
  m("m_gold", "mini", "Hạng Vàng đầu tiên", 1, (s) => Math.min(1, bestRankCount(s, 3)), { gold: 250, mats: { refine_dust: 2 } }),
  m("m_diamond", "mini", "Đạt hạng Kim Cương ở 3 mini game", 3, (s) => bestRankCount(s, 4), { gold: 800, mats: { forging_core: 1, enh_stone: 2 } }),
  m("m_fishdex", "collection", "Tay câu cừ khôi: bắt 8 loài cá khác nhau", 8, (s) => Object.keys(s.haven.fish).length, { gold: 350, mats: { pearl: 1 } }),
  m("m_legend", "collection", "Truyền thuyết Hồ Trăng: bắt một con cá Huyền thoại", 1,
    (s) => (Object.keys(s.haven.fish).some((id) => FISH_BY_ID[id] && FISH_RARITY[FISH_BY_ID[id].rarity].order >= 4) ? 1 : 0), { gold: 1000, mats: { elemental_essence: 1 } }),
  m("m_relics", "collection", "Nhà sưu tầm: tìm 6 cổ vật", 6, (s) => s.haven.relics.length, { gold: 500, mats: { enh_stone: 2 } }),
  m("m_forge", "craft", "Thợ cả: Tay Nghề Rèn đạt cấp 3", 3, (s) => {
    let lv = 1;
    let rest = s.haven.craft.forgeXp;
    while (lv < 10 && rest >= lv * 60) {
      rest -= lv * 60;
      lv += 1;
    }
    return lv;
  }, { gold: 400, mats: { silver_ore: 3 } }),
  m("m_recipes", "craft", "Nhà giả kim: khám phá 4 công thức", 4, (s) => s.haven.recipes.length, { gold: 300, mats: { magic_crystal: 1 } }),
  m("m_runes", "craft", "Bia đá thức tỉnh: khắc tổng cộng 10 cấp Cổ Ngữ", 10, (s) => RUNE_IDS.reduce((n, r) => n + Math.min(RUNE_MAX, s.haven.runes[r] ?? 0), 0), { gold: 600, mats: { rune_fragment: 4 } }),
  m("m_pets", "pet", "Bạn của muông thú: nuôi 3 thú cưng", 3, (s) => Object.keys(s.haven.pets.owned).length, { gold: 400, mats: { pet_food: 6 } }),
  m("m_expedition", "collection", "Nhà thám hiểm: hoàn thành 5 chuyến", 5, (s) => s.haven.expedition.done, { gold: 400, mats: { diamond_shard: 1 } }),
  m("m_win", "dungeon", "Khép Rift lần đầu", 1, (s) => Math.min(1, s.records.wins), { gold: 500, shards: 15, mats: { enh_stone: 1 } }),
];

export const QUEST_BY_ID = Object.fromEntries([...DAILY_POOL, ...WEEKLY_POOL, ...MILESTONES].map((q) => [q.id, q])) as Record<string, QuestDef>;

/* ------------------------------- reward track ----------------------------- */

export const ADV_XP_PER_LEVEL = 100;
export const ADV_MAX_LEVEL = 30;

const TRACK_CYCLE: Reward[] = [
  { gold: 150 },
  { mats: { herb: 4, slime_essence: 3 } },
  { mats: { enh_stone: 1 } },
  { gold: 300, mats: { coal: 4 } },
  { mats: { forging_core: 1 } },
  { shards: 15 },
  { mats: { enh_stone: 2 } },
  { mats: { pet_food: 5, race_token: 2 } },
  { gold: 500 },
  { mats: { elemental_essence: 1, diamond_shard: 1 } },
];

export const advLevel = (advXp: number) => Math.min(ADV_MAX_LEVEL, Math.floor(advXp / ADV_XP_PER_LEVEL));

/** Phần thưởng của mốc `level` (1..30). Mỗi vòng 10 mốc lặp lại với lượng lớn hơn. */
export function trackReward(level: number): Reward {
  const base = TRACK_CYCLE[(level - 1) % TRACK_CYCLE.length];
  const k = 1 + Math.floor((level - 1) / TRACK_CYCLE.length) * 0.5;
  const out: Reward = {};
  if (base.gold) out.gold = Math.round(base.gold * k);
  if (base.shards) out.shards = Math.round(base.shards * k);
  if (base.mats) {
    out.mats = {};
    for (const key of Object.keys(base.mats) as (keyof typeof base.mats)[]) out.mats[key] = Math.round((base.mats[key] ?? 0) * k);
  }
  return out;
}

/* --------------------------------- trạng thái ----------------------------- */

export const DAILY_COUNT = 3;
export const WEEKLY_COUNT = 3;
export const FREE_REROLLS = 1;
export const MAX_REROLLS = 3;
export const REROLL_COST = 60;

function pick(pool: QuestDef[], count: number, rng: Rng, exclude: string[] = []): QuestState[] {
  const cands = pool.filter((q) => !exclude.includes(q.id));
  const out: QuestState[] = [];
  const cats = new Set<QuestCategory>();
  // ưu tiên mỗi nhiệm vụ một nhóm khác nhau để không ép farm một hoạt động
  rng.shuffle(cands);
  for (const q of cands) {
    if (out.length >= count) break;
    if (cats.has(q.category) && cands.some((c) => !cats.has(c.category) && !out.some((o) => o.id === c.id))) continue;
    cats.add(q.category);
    out.push({ id: q.id, progress: 0, claimed: false });
  }
  for (const q of cands) {
    if (out.length >= count) break;
    if (!out.some((o) => o.id === q.id)) out.push({ id: q.id, progress: 0, claimed: false });
  }
  return out;
}

/** Sang ngày / tuần mới thì phát nhiệm vụ mới (nhiệm vụ cũ hết hạn). Trả true nếu có thay đổi. */
export function refreshBoard(save: SaveData, now: number) {
  const b = save.haven.board;
  const day = dayKey(now);
  const week = weekKey(now);
  let changed = false;
  if (b.day !== day || b.daily.length === 0 || b.daily.some((q) => !QUEST_BY_ID[q.id])) {
    b.day = day;
    b.daily = pick(DAILY_POOL, DAILY_COUNT, new Rng(seedOf(`d:${day}`)));
    b.rerolls = 0;
    changed = true;
  }
  if (b.week !== week || b.weekly.length === 0 || b.weekly.some((q) => !QUEST_BY_ID[q.id])) {
    b.week = week;
    b.weekly = pick(WEEKLY_POOL, WEEKLY_COUNT, new Rng(seedOf(`w:${week}`)));
    changed = true;
  }
  for (const q of MILESTONES) {
    if (!b.milestones[q.id]) {
      b.milestones[q.id] = { id: q.id, progress: 0, claimed: false };
      changed = true;
    }
  }
  return changed;
}

export type QuestStatus = "active" | "completed" | "claimed";

export function questProgress(save: SaveData, st: QuestState) {
  const def = QUEST_BY_ID[st.id];
  if (!def) return 0;
  const p = def.measure ? def.measure(save) : st.progress;
  return Math.max(0, Math.min(def.target, p));
}

export function questStatus(save: SaveData, st: QuestState): QuestStatus {
  if (st.claimed) return "claimed";
  const def = QUEST_BY_ID[st.id];
  return def && questProgress(save, st) >= def.target ? "completed" : "active";
}

/** Ghi nhận một sự kiện gameplay. Trả về các nhiệm vụ vừa hoàn thành để báo cho người chơi. */
export function questEvent(save: SaveData, type: string, n = 1): QuestDef[] {
  if (n <= 0) return [];
  const b = save.haven.board;
  b.counters[type] = (b.counters[type] ?? 0) + n;
  const done: QuestDef[] = [];
  for (const st of [...b.daily, ...b.weekly]) {
    const def = QUEST_BY_ID[st.id];
    if (!def || def.event !== type || st.claimed) continue;
    const before = st.progress;
    st.progress = Math.min(def.target, st.progress + n);
    if (before < def.target && st.progress >= def.target) done.push(def);
  }
  return done;
}

export function findQuest(save: SaveData, id: string): QuestState | null {
  const b = save.haven.board;
  return b.daily.find((q) => q.id === id) ?? b.weekly.find((q) => q.id === id) ?? b.milestones[id] ?? null;
}

/** Nhận thưởng một nhiệm vụ đã xong. Trả về phần thưởng, hoặc null nếu chưa xong / đã nhận. */
export function takeQuestReward(save: SaveData, id: string): Reward | null {
  const st = findQuest(save, id);
  const def = QUEST_BY_ID[id];
  if (!st || !def || questStatus(save, st) !== "completed") return null;
  st.claimed = true;
  if (def.measure) st.progress = def.target;
  return def.reward;
}

export const rerollCost = (save: SaveData) => (save.haven.board.rerolls < FREE_REROLLS ? 0 : REROLL_COST);

/** Đổi một nhiệm vụ ngày chưa xong lấy nhiệm vụ khác. Tối đa MAX_REROLLS lần mỗi ngày. */
export function rerollQuest(save: SaveData, id: string, now: number) {
  const b = save.haven.board;
  const i = b.daily.findIndex((q) => q.id === id);
  if (i < 0 || b.rerolls >= MAX_REROLLS) return false;
  if (questStatus(save, b.daily[i]) !== "active") return false;
  const cost = rerollCost(save);
  if (save.gold < cost) return false;
  const rng = new Rng(seedOf(`r:${dayKey(now)}:${b.rerolls}:${id}`));
  const next = pick(DAILY_POOL, 1, rng, b.daily.map((q) => q.id));
  if (!next.length) return false;
  save.gold -= cost;
  b.rerolls += 1;
  b.daily[i] = next[0];
  return true;
}

/** Nhận mốc Reward Track kế tiếp nếu đã đủ cấp. */
export function takeTrackReward(save: SaveData): { level: number; reward: Reward } | null {
  const b = save.haven.board;
  const lv = advLevel(b.advXp);
  if (b.trackClaimed >= lv) return null;
  b.trackClaimed += 1;
  return { level: b.trackClaimed, reward: trackReward(b.trackClaimed) };
}

/** Số thứ đang chờ nhận trên bảng (để hiện chấm báo ở sảnh). */
export function boardPending(save: SaveData) {
  const b = save.haven.board;
  let n = Math.max(0, advLevel(b.advXp) - b.trackClaimed);
  for (const st of [...b.daily, ...b.weekly, ...Object.values(b.milestones)]) if (questStatus(save, st) === "completed") n++;
  return n;
}
