/**
 * Phần save của Rift Haven (mini game, nguyên liệu, chế tác, thú cưng, nhiệm vụ,
 * thám hiểm). Nằm trong `SaveData.haven` để dùng chung SaveManager hiện có: cùng
 * một khoá localStorage, cùng cơ chế normalize khi tải, không đổi `version`.
 * Save cũ chưa có `haven` sẽ được điền giá trị mặc định mà không mất gì.
 */

import { MAT_BY_ID, type MatBag, type MatId } from "./materials";
import { MINI_IDS, type MiniId } from "../mini/types";

export type PotionId = "hp" | "atk" | "def" | "luck";
export const POTION_IDS: PotionId[] = ["hp", "atk", "def", "luck"];

export type RuneId = "might" | "guard" | "swift" | "vital" | "fortune" | "wisdom";
export const RUNE_IDS: RuneId[] = ["might", "guard", "swift", "vital", "fortune", "wisdom"];

export const TIER_COUNT = 3;

export interface MiniRecord {
  plays: number;
  /** Điểm cao nhất theo từng độ khó. */
  best: number[];
  /** Hạng cao nhất (0..4) theo từng độ khó. */
  rank: number[];
}

export interface PetState {
  lv: number;
  xp: number;
  /** Độ thân thiết 0..100. */
  bond: number;
  evolved: boolean;
}

export interface QuestState {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface ExpeditionState {
  zone: string;
  pet: string | null;
  /** Mốc thời gian bắt đầu (ms epoch) và thời lượng (ms). */
  startedAt: number;
  duration: number;
  seed: number;
}

export interface PendingCraft {
  kind: "forge" | "alchemy";
  mats: MatBag;
  gold: number;
}

export interface HavenSave {
  mats: MatBag;
  minis: Partial<Record<MiniId, MiniRecord>>;
  /** Số lượt đã chơi trong ngày, để tính "lượt thưởng đầy đủ". */
  daily: { day: string; plays: Partial<Record<MiniId, number>> };
  /** Sổ tay cá: số lần bắt và kích thước lớn nhất (cm). */
  fish: Record<string, { n: number; best: number }>;
  relics: string[];
  potions: Record<PotionId, number>;
  /** Bình thuốc sẽ mang vào run kế tiếp. */
  carry: Record<PotionId, boolean>;
  runes: Record<RuneId, number>;
  /** Công thức giả kim đã khám phá. */
  recipes: string[];
  craft: { forgeXp: number; alchemyXp: number };
  /** Nguyên liệu đã trừ cho một lượt chế tác chưa xong; hoàn lại nếu game bị tắt giữa chừng. */
  pending: PendingCraft | null;
  pets: {
    owned: Record<string, PetState>;
    active: string | null;
    /** Thời gian tốt nhất (giây) theo từng đường đua. */
    raceBest: Record<string, number>;
    raceWins: number;
  };
  board: {
    day: string;
    week: string;
    daily: QuestState[];
    weekly: QuestState[];
    milestones: Record<string, QuestState>;
    advXp: number;
    /** Mốc Reward Track cao nhất đã nhận. */
    trackClaimed: number;
    rerolls: number;
    /** Bộ đếm trọn đời cho cột mốc. */
    counters: Record<string, number>;
  };
  expedition: {
    active: ExpeditionState | null;
    /** Lần cuối game nhìn thấy đồng hồ hệ thống, để phát hiện chỉnh lùi giờ. */
    lastSeen: number;
    done: number;
    tamper: number;
  };
  /** Mẹo / giới thiệu đã xem. */
  seen: string[];
}

export function newMiniRecord(): MiniRecord {
  return { plays: 0, best: Array(TIER_COUNT).fill(0), rank: Array(TIER_COUNT).fill(0) };
}

export function newHaven(): HavenSave {
  return {
    mats: {},
    minis: {},
    daily: { day: "", plays: {} },
    fish: {},
    relics: [],
    potions: { hp: 0, atk: 0, def: 0, luck: 0 },
    carry: { hp: true, atk: true, def: true, luck: true },
    runes: { might: 0, guard: 0, swift: 0, vital: 0, fortune: 0, wisdom: 0 },
    recipes: ["potion_hp"],
    craft: { forgeXp: 0, alchemyXp: 0 },
    pending: null,
    // mọi người chơi bắt đầu với một bé Slime Mật để đua và dẫn theo
    pets: { owned: { honey: { lv: 1, xp: 0, bond: 0, evolved: false } }, active: "honey", raceBest: {}, raceWins: 0 },
    board: { day: "", week: "", daily: [], weekly: [], milestones: {}, advXp: 0, trackClaimed: 0, rerolls: 0, counters: {} },
    expedition: { active: null, lastSeen: 0, done: 0, tamper: 0 },
    seen: [],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, min = 0, max = 1e9) => Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));

function normMats(raw: unknown): MatBag {
  const out: MatBag = {};
  if (!isObj(raw)) return out;
  for (const k of Object.keys(raw)) {
    if (!(k in MAT_BY_ID)) continue;
    const n = int(raw[k], 0, 999999);
    if (n > 0) out[k as MatId] = n;
  }
  return out;
}

function normQuests(raw: unknown): QuestState[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q) => isObj(q) && typeof q.id === "string")
    .map((q) => ({ id: String((q as QuestState).id), progress: int((q as QuestState).progress), claimed: !!(q as QuestState).claimed }));
}

/** Sửa phần Haven hỏng hoặc thiếu trường thay vì làm mất tiến trình. */
export function normalizeHaven(raw: unknown): HavenSave {
  const f = newHaven();
  if (!isObj(raw)) return f;
  const h = f;
  h.mats = normMats(raw.mats);
  if (isObj(raw.minis)) {
    for (const id of MINI_IDS) {
      const r = raw.minis[id];
      if (!isObj(r)) continue;
      const rec = newMiniRecord();
      rec.plays = int(r.plays);
      for (let t = 0; t < TIER_COUNT; t++) {
        rec.best[t] = int(Array.isArray(r.best) ? r.best[t] : 0);
        rec.rank[t] = int(Array.isArray(r.rank) ? r.rank[t] : 0, 0, 4);
      }
      h.minis[id] = rec;
    }
  }
  if (isObj(raw.daily)) {
    h.daily.day = typeof raw.daily.day === "string" ? raw.daily.day : "";
    if (isObj(raw.daily.plays)) {
      for (const id of MINI_IDS) {
        const n = int(raw.daily.plays[id]);
        if (n > 0) h.daily.plays[id] = n;
      }
    }
  }
  if (isObj(raw.fish)) {
    for (const k of Object.keys(raw.fish)) {
      const v = raw.fish[k];
      if (isObj(v)) h.fish[k] = { n: int(v.n), best: Math.max(0, Number(v.best) || 0) };
    }
  }
  if (Array.isArray(raw.relics)) h.relics = [...new Set(raw.relics.filter((r): r is string => typeof r === "string"))];
  if (isObj(raw.potions)) for (const p of POTION_IDS) h.potions[p] = int(raw.potions[p], 0, 99);
  if (isObj(raw.carry)) for (const p of POTION_IDS) h.carry[p] = raw.carry[p] !== false;
  if (isObj(raw.runes)) for (const r of RUNE_IDS) h.runes[r] = int(raw.runes[r], 0, 5);
  if (Array.isArray(raw.recipes)) h.recipes = [...new Set(["potion_hp", ...raw.recipes.filter((r): r is string => typeof r === "string")])];
  if (isObj(raw.craft)) h.craft = { forgeXp: int(raw.craft.forgeXp), alchemyXp: int(raw.craft.alchemyXp) };
  if (isObj(raw.pending) && (raw.pending.kind === "forge" || raw.pending.kind === "alchemy")) {
    h.pending = { kind: raw.pending.kind, mats: normMats(raw.pending.mats), gold: int(raw.pending.gold) };
  }
  if (isObj(raw.pets)) {
    if (isObj(raw.pets.owned)) {
      const owned: Record<string, PetState> = {};
      for (const k of Object.keys(raw.pets.owned)) {
        const p = raw.pets.owned[k];
        if (isObj(p)) owned[k] = { lv: int(p.lv, 1, 20), xp: int(p.xp), bond: int(p.bond, 0, 100), evolved: !!p.evolved };
      }
      if (Object.keys(owned).length) h.pets.owned = owned;
    }
    const act = raw.pets.active;
    h.pets.active = typeof act === "string" && h.pets.owned[act] ? act : act === null ? null : Object.keys(h.pets.owned)[0] ?? null;
    if (isObj(raw.pets.raceBest)) {
      for (const k of Object.keys(raw.pets.raceBest)) {
        const v = Number(raw.pets.raceBest[k]);
        if (v > 0) h.pets.raceBest[k] = v;
      }
    }
    h.pets.raceWins = int(raw.pets.raceWins);
  }
  if (isObj(raw.board)) {
    const b = raw.board;
    h.board.day = typeof b.day === "string" ? b.day : "";
    h.board.week = typeof b.week === "string" ? b.week : "";
    h.board.daily = normQuests(b.daily);
    h.board.weekly = normQuests(b.weekly);
    if (isObj(b.milestones)) {
      for (const k of Object.keys(b.milestones)) {
        const q = b.milestones[k];
        if (isObj(q)) h.board.milestones[k] = { id: k, progress: int(q.progress), claimed: !!q.claimed };
      }
    }
    h.board.advXp = int(b.advXp);
    h.board.trackClaimed = int(b.trackClaimed, 0, 999);
    h.board.rerolls = int(b.rerolls, 0, 99);
    if (isObj(b.counters)) for (const k of Object.keys(b.counters)) h.board.counters[k] = int(b.counters[k]);
  }
  if (isObj(raw.expedition)) {
    const e = raw.expedition;
    if (isObj(e.active) && typeof e.active.zone === "string") {
      h.expedition.active = {
        zone: e.active.zone,
        pet: typeof e.active.pet === "string" ? e.active.pet : null,
        startedAt: Number(e.active.startedAt) || 0,
        duration: Math.max(60_000, Number(e.active.duration) || 60_000),
        seed: int(e.active.seed),
      };
    }
    h.expedition.lastSeen = Number(e.lastSeen) || 0;
    h.expedition.done = int(e.done);
    h.expedition.tamper = int(e.tamper);
  }
  if (Array.isArray(raw.seen)) h.seen = raw.seen.filter((s): s is string => typeof s === "string").slice(0, 200);
  return h;
}

/** Khoá ngày theo giờ địa phương: "2026-12-26". */
export function dayKey(now: number) {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Khoá tuần: ngày thứ Hai của tuần chứa `now`. */
export function weekKey(now: number) {
  const d = new Date(now);
  const dow = (d.getDay() + 6) % 7;
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow).getTime());
}

/** Hạt giống ổn định từ một chuỗi (ngày, tuần) để nhiệm vụ / puzzle hằng ngày tái lập được. */
export function seedOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}
