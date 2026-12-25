/**
 * Dữ liệu trang bị (GDD mục 4). Mọi món có unique ID, số liệu cân bằng nằm
 * hết ở đây để chỉnh được mà không đụng tới logic.
 *
 * Rarity (độ hiếm) và Star (bậc phát triển) là hai trục độc lập:
 *   chỉ số = base × rarity × itemLevel × star × enhancement.
 */

import type {
  ArmorLook,
  BootsLook,
  GlovesLook,
  HeadLook,
  OffhandLook,
  PantsLook,
  WeaponKind,
  WeaponLook,
} from "../render/chibi";

export type Slot =
  | "head"
  | "armor"
  | "pants"
  | "gloves"
  | "boots"
  | "mainHand"
  | "offHand";

export const SLOTS: Slot[] = [
  "head",
  "armor",
  "pants",
  "gloves",
  "boots",
  "mainHand",
  "offHand",
];

export const SLOT_NAME: Record<Slot, string> = {
  head: "Đầu",
  armor: "Áo giáp",
  pants: "Quần",
  gloves: "Găng tay",
  boots: "Giày",
  mainHand: "Vũ khí",
  offHand: "Tay phụ",
};

export type Rarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic";

export const RARITIES: Rarity[] = [
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
  "mythic",
];

export interface RarityInfo {
  name: string;
  color: string;
  dark: string;
  light: string;
  /** Hệ số chỉ số chính. */
  mult: number;
  /** Số dòng thuộc tính phụ. */
  affixes: number;
  /** Cấp cường hóa tối đa. */
  maxEnh: number;
  /** Giá trị khi phân giải thành Mảnh Rift. */
  shards: number;
}

export const RARITY_INFO: Record<Rarity, RarityInfo> = {
  common: { name: "Thường", color: "#b9b2a6", dark: "#857c70", light: "#ece6da", mult: 1, affixes: 0, maxEnh: 5, shards: 1 },
  uncommon: { name: "Khá", color: "#7cc576", dark: "#4f9552", light: "#d9f2cf", mult: 1.22, affixes: 1, maxEnh: 6, shards: 2 },
  rare: { name: "Hiếm", color: "#62a8e8", dark: "#3d77bd", light: "#d3e9ff", mult: 1.5, affixes: 2, maxEnh: 7, shards: 5 },
  epic: { name: "Sử thi", color: "#b07be6", dark: "#7b4bb8", light: "#ead9ff", mult: 1.85, affixes: 3, maxEnh: 8, shards: 12 },
  legendary: { name: "Huyền thoại", color: "#f2a93b", dark: "#c47a1a", light: "#ffeac2", mult: 2.3, affixes: 4, maxEnh: 9, shards: 30 },
  mythic: { name: "Thần thoại", color: "#f0607c", dark: "#b93558", light: "#ffd6df", mult: 2.9, affixes: 4, maxEnh: 10, shards: 80 },
};

export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);

/* --------------------------------- chỉ số -------------------------------- */

export type StatKey =
  | "atk"
  | "atkPct"
  | "hp"
  | "hpPct"
  | "def"
  | "crit"
  | "critDmg"
  | "atkSpeed"
  | "moveSpeed"
  | "cdr"
  | "lifesteal"
  | "pickup"
  | "gold"
  | "xp"
  | "healBonus"
  | "eliteDmg"
  | "dodge"
  | "dmgReduce";

export interface StatInfo {
  name: string;
  /** true = phần trăm. Chỉ số phần trăm không tăng theo item level. */
  pct: boolean;
}

export const STAT_INFO: Record<StatKey, StatInfo> = {
  atk: { name: "Sát thương", pct: false },
  atkPct: { name: "Sát thương", pct: true },
  hp: { name: "Máu tối đa", pct: false },
  hpPct: { name: "Máu tối đa", pct: true },
  def: { name: "Giáp", pct: false },
  crit: { name: "Tỉ lệ chí mạng", pct: true },
  critDmg: { name: "Sát thương chí mạng", pct: true },
  atkSpeed: { name: "Tốc độ đánh", pct: true },
  moveSpeed: { name: "Tốc độ chạy", pct: true },
  cdr: { name: "Giảm hồi chiêu", pct: true },
  lifesteal: { name: "Hút máu", pct: true },
  pickup: { name: "Tầm nhặt", pct: true },
  gold: { name: "Vàng nhận được", pct: true },
  xp: { name: "Kinh nghiệm", pct: true },
  healBonus: { name: "Hiệu quả hồi máu", pct: true },
  eliteDmg: { name: "Sát thương lên Elite/Boss", pct: true },
  dodge: { name: "Né tránh", pct: true },
  dmgReduce: { name: "Giảm sát thương", pct: true },
};

export function formatStat(stat: StatKey, value: number) {
  const info = STAT_INFO[stat];
  const v = info.pct ? `${Math.round(value * 10) / 10}%` : String(Math.round(value));
  return `+${v} ${info.name}`;
}

/** Thuộc tính phụ có thể roll, kèm khoảng giá trị ở rarity Thường, item level 1. */
export const AFFIX_POOL: { stat: StatKey; min: number; max: number; weight: number; slots?: Slot[] }[] = [
  { stat: "atk", min: 1.5, max: 3, weight: 10 },
  { stat: "hp", min: 8, max: 16, weight: 10 },
  { stat: "def", min: 2, max: 4, weight: 8 },
  { stat: "crit", min: 2, max: 4, weight: 8 },
  { stat: "critDmg", min: 6, max: 12, weight: 7 },
  { stat: "atkSpeed", min: 3, max: 6, weight: 7 },
  { stat: "moveSpeed", min: 2, max: 4, weight: 6 },
  { stat: "cdr", min: 2, max: 4, weight: 6 },
  { stat: "lifesteal", min: 0.8, max: 1.6, weight: 4 },
  { stat: "pickup", min: 10, max: 20, weight: 4 },
  { stat: "gold", min: 5, max: 10, weight: 4 },
  { stat: "xp", min: 5, max: 10, weight: 4 },
  { stat: "healBonus", min: 6, max: 12, weight: 3 },
  { stat: "eliteDmg", min: 4, max: 8, weight: 5 },
  { stat: "dodge", min: 1.5, max: 3, weight: 3 },
];

/* ---------------------------------- item --------------------------------- */

export type EquipLook =
  | { slot: "head"; look: HeadLook }
  | { slot: "armor"; look: ArmorLook }
  | { slot: "pants"; look: PantsLook }
  | { slot: "gloves"; look: GlovesLook }
  | { slot: "boots"; look: BootsLook }
  | { slot: "mainHand"; look: WeaponLook }
  | { slot: "offHand"; look: OffhandLook };

export interface ItemBase {
  id: string;
  slot: Slot;
  name: string;
  minRarity: Rarity;
  maxRarity: Rarity;
  main: { stat: StatKey; base: number };
  /** Chỉ số cố định thứ hai (không tính là affix). */
  second?: { stat: StatKey; base: number };
  visual: EquipLook;
  weaponType?: WeaponKind;
  twoHanded?: boolean;
  setId?: string;
  flavor: string;
}

/** Một món đồ cụ thể trong túi người chơi (được lưu trong save). */
export interface Item {
  uid: string;
  baseId: string;
  rarity: Rarity;
  /** Bậc sao 1..5. */
  star: number;
  ilvl: number;
  /** Cấp cường hóa. */
  enh: number;
  affixes: { stat: StatKey; value: number }[];
  isNew?: boolean;
}

const GOLD = "#f2c14e";

export const ITEM_BASES: ItemBase[] = [
  /* -------------------------------- đầu -------------------------------- */
  {
    id: "head_leaf_cap", slot: "head", name: "Mũ Lá Rừng", minRarity: "common", maxRarity: "rare",
    main: { stat: "hp", base: 14 }, setId: "forest",
    visual: { slot: "head", look: { kind: "leaf_cap", main: "#6fb86a", trim: "#4f8f52", accent: "#c6e86f" } },
    flavor: "Khâu từ lá cổ thụ không bao giờ héo.",
  },
  {
    id: "head_iron_helm", slot: "head", name: "Mũ Sắt Tân Binh", minRarity: "common", maxRarity: "epic",
    main: { stat: "def", base: 5 }, second: { stat: "hp", base: 8 }, setId: "knight",
    visual: { slot: "head", look: { kind: "iron_helm", main: "#aebccb", trim: "#5d7fb5", accent: GOLD } },
    flavor: "Hơi nặng, nhưng đỡ được cả cú húc của Heo Gai.",
  },
  {
    id: "head_feather_cap", slot: "head", name: "Mũ Lông Vũ", minRarity: "uncommon", maxRarity: "epic",
    main: { stat: "crit", base: 3 }, second: { stat: "hp", base: 8 },
    visual: { slot: "head", look: { kind: "feather_cap", main: "#5b7fc0", trim: GOLD, accent: "#ffd75e" } },
    flavor: "Chiếc lông vàng luôn chỉ về phía kho báu.",
  },
  {
    id: "head_witch_hat", slot: "head", name: "Mũ Phù Thủy Hoa", minRarity: "rare", maxRarity: "legendary",
    main: { stat: "cdr", base: 4 }, second: { stat: "hp", base: 10 },
    visual: { slot: "head", look: { kind: "witch_hat", main: "#e8788a", trim: "#5b7fc0", accent: "#ffd75e" } },
    flavor: "Bông hoa trên vành nón nở mỗi khi bạn niệm phép.",
  },
  {
    id: "head_rift_crown", slot: "head", name: "Vương Miện Rift", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "atkPct", base: 4 }, second: { stat: "hp", base: 14 },
    visual: { slot: "head", look: { kind: "crown", main: GOLD, trim: "#e09a2e", accent: "#b48cff" } },
    flavor: "Đúc từ mảnh vỡ của chính vết nứt thời không.",
  },
  /* -------------------------------- áo --------------------------------- */
  {
    id: "armor_traveler_tunic", slot: "armor", name: "Áo Lữ Khách", minRarity: "common", maxRarity: "rare",
    main: { stat: "hp", base: 30 },
    visual: { slot: "armor", look: { kind: "tunic", main: "#6f95c9", trim: "#e3e9f4", accent: GOLD, cape: "#3f9a94" } },
    flavor: "Bộ áo đầu tiên của mọi nhà thám hiểm.",
  },
  {
    id: "armor_forest_tunic", slot: "armor", name: "Áo Rừng Xanh", minRarity: "common", maxRarity: "epic",
    main: { stat: "hp", base: 28 }, second: { stat: "def", base: 2 }, setId: "forest",
    visual: { slot: "armor", look: { kind: "tunic", main: "#69b578", trim: "#f4e0a8", accent: GOLD } },
    flavor: "Nhuộm bằng rêu phát sáng của Khu Rừng Phép Thuật.",
  },
  {
    id: "armor_sun_shirt", slot: "armor", name: "Áo Nắng Mai", minRarity: "uncommon", maxRarity: "epic",
    main: { stat: "hp", base: 26 }, second: { stat: "atkSpeed", base: 3 },
    visual: { slot: "armor", look: { kind: "tunic", main: "#f4c95d", trim: "#fff5d6", accent: "#e09a2e" } },
    flavor: "Ấm như tia nắng đầu ngày.",
  },
  {
    id: "armor_royal_coat", slot: "armor", name: "Áo Choàng Hoàng Gia", minRarity: "rare", maxRarity: "legendary",
    main: { stat: "hp", base: 32 }, second: { stat: "atk", base: 2 },
    visual: { slot: "armor", look: { kind: "coat", main: "#e0606e", trim: GOLD, accent: GOLD, pauldrons: true, cape: "#8e3b52" } },
    flavor: "Từng thuộc về một vị hoàng tử mê phiêu lưu.",
  },
  {
    id: "armor_star_robe", slot: "armor", name: "Áo Thuật Sĩ Tinh Tú", minRarity: "rare", maxRarity: "mythic",
    main: { stat: "hp", base: 26 }, second: { stat: "cdr", base: 4 },
    visual: { slot: "armor", look: { kind: "robe", main: "#7a6bc9", trim: GOLD, accent: "#ffd75e", cape: "#4c4291" } },
    flavor: "Những vì sao thêu trên áo dịch chuyển theo bầu trời thật.",
  },
  {
    id: "armor_knight_plate", slot: "armor", name: "Giáp Kỵ Sĩ Bình Minh", minRarity: "epic", maxRarity: "mythic",
    main: { stat: "hp", base: 36 }, second: { stat: "def", base: 6 }, setId: "knight",
    visual: { slot: "armor", look: { kind: "plate", main: "#cdd9e6", trim: "#5d7fb5", accent: GOLD, pauldrons: true, cape: "#3b5fa8" } },
    flavor: "Sáng lên mỗi khi chủ nhân che chắn cho người khác.",
  },
  /* -------------------------------- quần ------------------------------- */
  {
    id: "pants_cloth", slot: "pants", name: "Quần Vải Thô", minRarity: "common", maxRarity: "rare",
    main: { stat: "hp", base: 16 },
    visual: { slot: "pants", look: { kind: "long", main: "#6b4a3f", trim: "#553a32" } },
    flavor: "Bền, và có rất nhiều túi.",
  },
  {
    id: "pants_forest", slot: "pants", name: "Quần Rừng Xanh", minRarity: "common", maxRarity: "epic",
    main: { stat: "hp", base: 15 }, second: { stat: "moveSpeed", base: 1.5 }, setId: "forest",
    visual: { slot: "pants", look: { kind: "long", main: "#4d7a58", trim: "#3b6146" } },
    flavor: "Không vướng gai dù chạy xuyên bụi rậm.",
  },
  {
    id: "pants_royal", slot: "pants", name: "Quần Lụa Hoàng Gia", minRarity: "rare", maxRarity: "legendary",
    main: { stat: "hp", base: 18 }, second: { stat: "dodge", base: 2 },
    visual: { slot: "pants", look: { kind: "long", main: "#f3ead8", trim: GOLD } },
    flavor: "Mềm tới mức bước đi không thành tiếng.",
  },
  {
    id: "pants_plate", slot: "pants", name: "Giáp Chân Kỵ Sĩ", minRarity: "epic", maxRarity: "mythic",
    main: { stat: "hp", base: 20 }, second: { stat: "def", base: 4 }, setId: "knight",
    visual: { slot: "pants", look: { kind: "greaves", main: "#4c5f85", trim: "#cdd9e6" } },
    flavor: "Mỗi bước chân là một lời tuyên thệ.",
  },
  /* ------------------------------- găng tay ----------------------------- */
  {
    id: "gloves_leather", slot: "gloves", name: "Găng Da", minRarity: "common", maxRarity: "rare",
    main: { stat: "atk", base: 2 },
    visual: { slot: "gloves", look: { main: "#9c6b45", trim: "#7a5038" } },
    flavor: "Sờn ở đúng chỗ tay cầm kiếm.",
  },
  {
    id: "gloves_forest", slot: "gloves", name: "Găng Rừng Xanh", minRarity: "common", maxRarity: "epic",
    main: { stat: "atk", base: 1.8 }, second: { stat: "crit", base: 1.5 }, setId: "forest",
    visual: { slot: "gloves", look: { main: "#5d9a62", trim: "#f4e0a8" } },
    flavor: "Đan từ dây leo biết tự siết chặt.",
  },
  {
    id: "gloves_silk", slot: "gloves", name: "Găng Lụa Nhanh Tay", minRarity: "uncommon", maxRarity: "legendary",
    main: { stat: "atkSpeed", base: 5 }, second: { stat: "atk", base: 1 },
    visual: { slot: "gloves", look: { main: "#ffffff", trim: GOLD } },
    flavor: "Nhẹ như không đeo gì.",
  },
  {
    id: "gloves_gauntlet", slot: "gloves", name: "Găng Thép Kỵ Sĩ", minRarity: "rare", maxRarity: "mythic",
    main: { stat: "atk", base: 2.6 }, second: { stat: "def", base: 2 }, setId: "knight",
    visual: { slot: "gloves", look: { main: "#b8c6d6", trim: "#5d7fb5" } },
    flavor: "Một cú đấm cũng đáng sợ như một nhát kiếm.",
  },
  /* -------------------------------- giày ------------------------------- */
  {
    id: "boots_leather", slot: "boots", name: "Ủng Da Lữ Hành", minRarity: "common", maxRarity: "rare",
    main: { stat: "moveSpeed", base: 3 }, second: { stat: "hp", base: 6 },
    visual: { slot: "boots", look: { main: "#a8703f", trim: "#c98f55" } },
    flavor: "Đã đi qua bảy vùng đất mà chưa thủng đế.",
  },
  {
    id: "boots_forest", slot: "boots", name: "Ủng Rừng Xanh", minRarity: "common", maxRarity: "epic",
    main: { stat: "moveSpeed", base: 3.2 }, second: { stat: "hp", base: 5 }, setId: "forest",
    visual: { slot: "boots", look: { main: "#5d8f58", trim: "#f4e0a8" } },
    flavor: "Đế lót rêu, êm như đi trên mây.",
  },
  {
    id: "boots_winged", slot: "boots", name: "Giày Gió", minRarity: "uncommon", maxRarity: "legendary",
    main: { stat: "moveSpeed", base: 4.5 }, second: { stat: "dodge", base: 1.5 },
    visual: { slot: "boots", look: { main: "#f6f1e6", trim: "#7ec8e3", wings: true } },
    flavor: "Đôi cánh nhỏ vẫy liên hồi khi bạn chạy.",
  },
  {
    id: "boots_plate", slot: "boots", name: "Ủng Thép Kỵ Sĩ", minRarity: "rare", maxRarity: "mythic",
    main: { stat: "hp", base: 14 }, second: { stat: "def", base: 3 }, setId: "knight",
    visual: { slot: "boots", look: { main: "#8fa3ba", trim: "#5d7fb5" } },
    flavor: "Nặng, nhưng không gì xô ngã được.",
  },
  /* ------------------------------- vũ khí ------------------------------ */
  {
    id: "weapon_iron_sword", slot: "mainHand", name: "Kiếm Sắt", minRarity: "common", maxRarity: "uncommon",
    main: { stat: "atk", base: 8 }, weaponType: "sword",
    visual: { slot: "mainHand", look: { kind: "sword", tier: 0, blade: "#dfe6ee", trim: "#b98a4a", gem: "#b98a4a" } },
    flavor: "Thanh kiếm tập sự. Cân bằng, đáng tin cậy.",
  },
  {
    id: "weapon_crystal_sword", slot: "mainHand", name: "Kiếm Pha Lê", minRarity: "rare", maxRarity: "epic",
    main: { stat: "atk", base: 8.4 }, second: { stat: "crit", base: 3 }, weaponType: "sword",
    visual: { slot: "mainHand", look: { kind: "sword", tier: 1, blade: "#a8e3ee", trim: GOLD, gem: "#5fb6e8" } },
    flavor: "Lưỡi kiếm trong suốt mài từ pha lê hồ băng.",
  },
  {
    id: "weapon_dawn_sword", slot: "mainHand", name: "Thánh Kiếm Bình Minh", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "atk", base: 9 }, second: { stat: "crit", base: 5 }, weaponType: "sword",
    visual: { slot: "mainHand", look: { kind: "sword", tier: 2, blade: "#fff1c2", trim: GOLD, gem: "#ff9a5c" } },
    flavor: "Tia sáng đầu tiên của bình minh, rèn thành lưỡi thép.",
  },
  {
    id: "weapon_oak_greatsword", slot: "mainHand", name: "Đại Kiếm Sồi Thép", minRarity: "common", maxRarity: "uncommon",
    main: { stat: "atk", base: 11 }, weaponType: "greatsword", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "greatsword", tier: 0, blade: "#cfd8e2", trim: "#8a6a4a", gem: "#8a6a4a" } },
    flavor: "To gần bằng người cầm nó.",
  },
  {
    id: "weapon_ember_greatsword", slot: "mainHand", name: "Đại Kiếm Hỏa Tinh", minRarity: "rare", maxRarity: "epic",
    main: { stat: "atk", base: 11.6 }, second: { stat: "critDmg", base: 10 }, weaponType: "greatsword", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "greatsword", tier: 1, blade: "#f0d9c0", trim: GOLD, gem: "#ff7a4a" } },
    flavor: "Lõi kiếm là một đốm than không bao giờ nguội.",
  },
  {
    id: "weapon_dragon_greatsword", slot: "mainHand", name: "Diệt Long Kiếm", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "atk", base: 12.5 }, second: { stat: "critDmg", base: 16 }, weaponType: "greatsword", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "greatsword", tier: 2, blade: "#ffe1b0", trim: GOLD, gem: "#ff5a3c" } },
    flavor: "Tương truyền đã chém đôi một cơn bão lửa.",
  },
  {
    id: "weapon_hunter_bow", slot: "mainHand", name: "Cung Thợ Săn", minRarity: "common", maxRarity: "uncommon",
    main: { stat: "atk", base: 7 }, weaponType: "bow", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "bow", tier: 0, blade: "#a8703f", trim: "#7a5038", gem: GOLD } },
    flavor: "Dây cung bện từ tơ nhện rừng.",
  },
  {
    id: "weapon_leaf_bow", slot: "mainHand", name: "Cung Gió Lá", minRarity: "rare", maxRarity: "epic",
    main: { stat: "atk", base: 7.4 }, second: { stat: "atkSpeed", base: 5 }, weaponType: "bow", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "bow", tier: 1, blade: "#6fb86a", trim: GOLD, gem: "#c6e86f" } },
    flavor: "Mỗi mũi tên mang theo một cơn gió nhỏ.",
  },
  {
    id: "weapon_moon_bow", slot: "mainHand", name: "Cung Nguyệt Thần", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "atk", base: 8 }, second: { stat: "atkSpeed", base: 8 }, weaponType: "bow", twoHanded: true,
    visual: { slot: "mainHand", look: { kind: "bow", tier: 2, blade: "#cfe4ff", trim: GOLD, gem: "#9fd0ff" } },
    flavor: "Uốn từ một mảnh trăng khuyết.",
  },
  {
    id: "weapon_spirit_staff", slot: "mainHand", name: "Trượng Gỗ Linh", minRarity: "common", maxRarity: "uncommon",
    main: { stat: "atk", base: 7.5 }, weaponType: "staff",
    visual: { slot: "mainHand", look: { kind: "staff", tier: 0, blade: "#9c6b45", trim: "#b98a4a", gem: "#7ee0ff" } },
    flavor: "Cành cây vẫn còn thì thầm phép thuật.",
  },
  {
    id: "weapon_star_staff", slot: "mainHand", name: "Trượng Tinh Tú", minRarity: "rare", maxRarity: "epic",
    main: { stat: "atk", base: 8 }, second: { stat: "cdr", base: 5 }, weaponType: "staff",
    visual: { slot: "mainHand", look: { kind: "staff", tier: 1, blade: "#9c6b45", trim: GOLD, gem: "#ffd75e" } },
    flavor: "Ngôi sao nhỏ trên đỉnh trượng chưa từng tắt.",
  },
  {
    id: "weapon_eclipse_staff", slot: "mainHand", name: "Trượng Nguyệt Thực", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "atk", base: 8.6 }, second: { stat: "cdr", base: 8 }, weaponType: "staff",
    visual: { slot: "mainHand", look: { kind: "staff", tier: 2, blade: "#9c6b45", trim: "#e9e2ff", gem: "#c9a0ff" } },
    flavor: "Giữ trong mình bóng tối của một lần nguyệt thực.",
  },
  /* ------------------------------- tay phụ ----------------------------- */
  {
    id: "offhand_wood_shield", slot: "offHand", name: "Khiên Gỗ Sồi", minRarity: "common", maxRarity: "uncommon",
    main: { stat: "def", base: 6 }, second: { stat: "hp", base: 10 },
    visual: { slot: "offHand", look: { kind: "shield", tier: 0, main: "#b98a4a", trim: "#e3b65a", emblem: GOLD } },
    flavor: "Đầy vết xước, mỗi vết là một câu chuyện.",
  },
  {
    id: "offhand_knight_shield", slot: "offHand", name: "Khiên Kỵ Sĩ", minRarity: "rare", maxRarity: "epic",
    main: { stat: "def", base: 7 }, second: { stat: "hp", base: 14 }, setId: "knight",
    visual: { slot: "offHand", look: { kind: "shield", tier: 1, main: "#5d7fb5", trim: "#dfe6ee", emblem: GOLD } },
    flavor: "Huy hiệu đôi cánh của đội cận vệ cổ.",
  },
  {
    id: "offhand_aegis", slot: "offHand", name: "Khiên Thánh Quang", minRarity: "legendary", maxRarity: "mythic",
    main: { stat: "def", base: 8.5 }, second: { stat: "dmgReduce", base: 4 },
    visual: { slot: "offHand", look: { kind: "shield", tier: 2, main: "#fff1c2", trim: GOLD, emblem: "#7ee0ff" } },
    flavor: "Không lưỡi kiếm nào để lại dấu trên mặt khiên này.",
  },
];

export const ITEM_BASE_BY_ID: Record<string, ItemBase> = Object.fromEntries(
  ITEM_BASES.map((b) => [b.id, b]),
);

export interface SetDef {
  id: string;
  name: string;
  bonuses: { pieces: number; stats: Partial<Record<StatKey, number>>; text: string }[];
}

export const SETS: Record<string, SetDef> = {
  forest: {
    id: "forest",
    name: "Lữ Khách Rừng Xanh",
    bonuses: [
      { pieces: 2, stats: { moveSpeed: 8 }, text: "2 món: +8% Tốc độ chạy" },
      { pieces: 4, stats: { atkPct: 15 }, text: "4 món: +15% Sát thương" },
    ],
  },
  knight: {
    id: "knight",
    name: "Kỵ Sĩ Bình Minh",
    bonuses: [
      { pieces: 2, stats: { def: 12 }, text: "2 món: +12 Giáp" },
      { pieces: 4, stats: { hpPct: 20 }, text: "4 món: +20% Máu tối đa" },
    ],
  },
};

/** Bộ đồ khởi đầu (đúng theo hình tham chiếu: áo xanh, áo choàng xanh lục, khiên gỗ). */
export const STARTER_ITEMS: { baseId: string; equip: boolean }[] = [
  { baseId: "weapon_iron_sword", equip: true },
  { baseId: "weapon_oak_greatsword", equip: false },
  { baseId: "weapon_hunter_bow", equip: false },
  { baseId: "weapon_spirit_staff", equip: false },
  { baseId: "offhand_wood_shield", equip: true },
  { baseId: "armor_traveler_tunic", equip: true },
  { baseId: "pants_cloth", equip: true },
  { baseId: "gloves_leather", equip: true },
  { baseId: "boots_leather", equip: true },
];

export const WEAPON_TYPE_NAME: Record<WeaponKind, string> = {
  sword: "Kiếm & Khiên",
  greatsword: "Đại Kiếm",
  bow: "Cung",
  staff: "Trượng Phép",
};
