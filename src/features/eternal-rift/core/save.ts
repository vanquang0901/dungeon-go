/**
 * SaveManager: lưu local (GDD 13.1) bằng localStorage, có version để migrate.
 * Tiến trình vĩnh viễn (GDD 10.2) nằm ở đây; nâng cấp trong run không được lưu.
 * Người chơi đã đăng nhập còn được đồng bộ lên Supabase: xem ../cloud/sync.ts.
 */

import { Rng } from "./rng";
import { type Item, type Slot, STARTER_ITEMS } from "../data/equipment";
import { baseOf, createItem } from "../game/items";
import { addMats } from "../meta/materials";
import { type HavenSave, newHaven, normalizeHaven } from "../meta/progress";
import type { Appearance, WeaponKind } from "../render/chibi";

export const SAVE_KEY = "eternal-rift-save-v1";
export const INVENTORY_CAP = 72;

export interface Settings {
  music: number;
  sfx: number;
  shake: boolean;
  damageNumbers: boolean;
}

export interface SaveData {
  version: 1;
  name: string;
  character: Appearance;
  level: number;
  xp: number;
  gold: number;
  shards: number;
  inventory: Item[];
  equipped: Partial<Record<Slot, string>>;
  /** Kinh nghiệm thuần thục theo từng loại vũ khí. */
  mastery: Record<WeaponKind, number>;
  difficulty: number;
  difficultyUnlocked: number;
  records: {
    runs: number;
    wins: number;
    bestWave: number;
    kills: number;
    bossKills: number;
    fastestWin: number;
  };
  settings: Settings;
  seenHelp: boolean;
  /** Rift Haven: mini game, nguyên liệu, chế tác, thú cưng, nhiệm vụ, thám hiểm. */
  haven: HavenSave;
}

export const HAIR_COLORS = ["#8a5a3c", "#f2a36b", "#f4d27a", "#3d3a4f", "#e98fb0", "#8fc7e8", "#b9a2e8", "#e8e2d8"];
export const EYE_COLORS = ["#2fa7b5", "#c2557a", "#5c8fd6", "#6fae58", "#b0782f", "#8a6fd1"];
export const SKIN_COLORS = ["#fde0c4", "#fcd9b8", "#f2c39b", "#d9a07a", "#b97f5c", "#8f5f47"];

export const PRESET_MALE: Appearance = { gender: "male", skin: "#fcd9b8", hair: "#8a5a3c", eyes: "#2fa7b5" };
export const PRESET_FEMALE: Appearance = { gender: "female", skin: "#fde0c4", hair: "#f2a36b", eyes: "#c2557a" };

export function newSave(): SaveData {
  const rng = new Rng(20261226);
  const inventory: Item[] = [];
  const equipped: Partial<Record<Slot, string>> = {};
  for (const s of STARTER_ITEMS) {
    const it = createItem(s.baseId, "common", 1, rng);
    it.isNew = false;
    inventory.push(it);
    if (s.equip) equipped[baseOf(it).slot] = it.uid;
  }
  return {
    version: 1,
    name: "Lữ Khách",
    character: { ...PRESET_MALE },
    level: 1,
    xp: 0,
    gold: 0,
    shards: 0,
    inventory,
    equipped,
    mastery: { sword: 0, greatsword: 0, bow: 0, staff: 0 },
    difficulty: 0,
    difficultyUnlocked: 0,
    records: { runs: 0, wins: 0, bestWave: 0, kills: 0, bossKills: 0, fastestWin: 0 },
    settings: { music: 0.6, sfx: 0.8, shake: true, damageNumbers: true },
    seenHelp: false,
    haven: newHaven(),
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Sửa save hỏng hoặc thiếu trường thay vì làm mất tiến trình của người chơi. */
export function normalizeSave(raw: unknown): SaveData {
  const fresh = newSave();
  if (!isObject(raw) || raw.version !== 1) return fresh;
  const s = { ...fresh, ...raw } as SaveData;
  s.character = { ...fresh.character, ...(isObject(raw.character) ? raw.character : {}) } as Appearance;
  s.mastery = { ...fresh.mastery, ...(isObject(raw.mastery) ? raw.mastery : {}) } as SaveData["mastery"];
  s.records = { ...fresh.records, ...(isObject(raw.records) ? raw.records : {}) } as SaveData["records"];
  s.settings = { ...fresh.settings, ...(isObject(raw.settings) ? raw.settings : {}) } as Settings;
  s.inventory = Array.isArray(raw.inventory)
    ? (raw.inventory as Item[]).filter((i) => isObject(i) && typeof i.uid === "string" && !!safeBase(i))
    : fresh.inventory;
  s.equipped = isObject(raw.equipped) ? { ...(raw.equipped as SaveData["equipped"]) } : {};
  // Gỡ tham chiếu tới món đồ không còn tồn tại.
  for (const slot of Object.keys(s.equipped) as Slot[]) {
    const it = s.inventory.find((i) => i.uid === s.equipped[slot]);
    if (!it || baseOf(it).slot !== slot) delete s.equipped[slot];
  }
  // Luôn phải có vũ khí chính.
  if (!s.equipped.mainHand) {
    let w = s.inventory.find((i) => baseOf(i).slot === "mainHand");
    if (!w) {
      w = createItem("weapon_iron_sword", "common", 1, new Rng(1));
      w.isNew = false;
      s.inventory.push(w);
    }
    s.equipped.mainHand = w.uid;
  }
  s.level = Math.max(1, Math.floor(Number(s.level) || 1));
  s.xp = Math.max(0, Number(s.xp) || 0);
  s.gold = Math.max(0, Math.floor(Number(s.gold) || 0));
  s.shards = Math.max(0, Math.floor(Number(s.shards) || 0));
  s.difficultyUnlocked = Math.max(0, Math.min(3, Math.floor(Number(s.difficultyUnlocked) || 0)));
  s.difficulty = Math.max(0, Math.min(s.difficultyUnlocked, Math.floor(Number(s.difficulty) || 0)));
  s.haven = normalizeHaven(raw.haven);
  // Game bị tắt giữa một lượt chế tác: trả lại đúng những gì đã trừ.
  if (s.haven.pending) {
    addMats(s.haven.mats, s.haven.pending.mats);
    s.gold += s.haven.pending.gold;
    s.haven.pending = null;
  }
  return s;
}

function safeBase(i: Item) {
  try {
    return baseOf(i);
  } catch {
    return null;
  }
}

export function loadSave(): SaveData {
  try {
    const txt = window.localStorage.getItem(SAVE_KEY);
    if (!txt) return newSave();
    return normalizeSave(JSON.parse(txt));
  } catch {
    return newSave();
  }
}

type SaveListener = (save: SaveData) => void;
let saveListener: SaveListener | null = null;

/** Nơi nghe mọi lần game ghi save (lớp đồng bộ tài khoản); null để gỡ. */
export function setSaveListener(fn: SaveListener | null) {
  saveListener = fn;
}

export function writeSave(save: SaveData) {
  let ok = true;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    ok = false;
  }
  // Báo cả khi máy hết chỗ lưu: bản trên tài khoản vẫn cần được cập nhật.
  saveListener?.(save);
  return ok;
}

export function hasSave() {
  try {
    return window.localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

/* ------------------------------ cấp nhân vật ----------------------------- */

export const MAX_LEVEL = 40;
export const xpForLevel = (level: number) => Math.round(140 * Math.pow(level, 1.5));

/** Cộng XP, trả về số cấp vừa lên. */
export function addXp(save: SaveData, amount: number) {
  let ups = 0;
  save.xp += Math.max(0, Math.round(amount));
  while (save.level < MAX_LEVEL && save.xp >= xpForLevel(save.level)) {
    save.xp -= xpForLevel(save.level);
    save.level += 1;
    ups += 1;
  }
  if (save.level >= MAX_LEVEL) save.xp = Math.min(save.xp, xpForLevel(MAX_LEVEL));
  return ups;
}

export const MAX_MASTERY = 10;
export const masteryXpFor = (lv: number) => 400 + lv * 350;

export function masteryLevel(xp: number) {
  let lv = 0;
  let rest = xp;
  while (lv < MAX_MASTERY && rest >= masteryXpFor(lv)) {
    rest -= masteryXpFor(lv);
    lv += 1;
  }
  return { level: lv, rest, need: masteryXpFor(lv) };
}
