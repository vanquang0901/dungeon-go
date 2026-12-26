/**
 * Dữ liệu sưu tập của Rift Haven: sổ tay cá, mồi và cần câu, cổ vật, bia cổ ngữ.
 * Chỉ là bảng số liệu; logic nằm ở mini game tương ứng và `meta/haven.ts`.
 */

import type { MatBag, MatId } from "./materials";
import type { HavenSave, RuneId } from "./progress";

/* ---------------------------------- cá ----------------------------------- */

export type FishRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";
export const FISH_RARITY: Record<FishRarity, { name: string; color: string; order: number }> = {
  common: { name: "Thường", color: "#b9b2a6", order: 0 },
  uncommon: { name: "Khá", color: "#7cc576", order: 1 },
  rare: { name: "Hiếm", color: "#62a8e8", order: 2 },
  epic: { name: "Sử thi", color: "#b07be6", order: 3 },
  legendary: { name: "Huyền thoại", color: "#f2a93b", order: 4 },
};

/** Cách cá vùng vẫy khi bị kéo. */
export type FishBehavior = "calm" | "sinker" | "jumper" | "zigzag" | "darter" | "ghost" | "dragon";
export type FishShape = "round" | "long" | "flat" | "puffer" | "koi" | "eel" | "ray" | "dragon" | "boot" | "frog";

export interface FishDef {
  id: string;
  name: string;
  rarity: FishRarity;
  behavior: FishBehavior;
  shape: FishShape;
  color: string;
  accent: string;
  /** Điểm và vàng nền khi bắt được (nhân theo kích thước). */
  value: number;
  /** Khoảng kích thước (cm). */
  size: [number, number];
  /** Vùng nước có thể gặp: 0 gần bờ, 1 giữa hồ, 2 vùng sâu. */
  zones: number[];
  /** Buổi câu có thể gặp: 0 ban ngày, 1 hoàng hôn, 2 đêm trăng. */
  tiers: number[];
  weight: number;
  /** Độ khoẻ 0..1: cá càng khoẻ khung xanh càng khó giữ. */
  strength: number;
  loot: MatBag;
  desc: string;
}

export const FISH: FishDef[] = [
  { id: "minnow", name: "Cá Tuế Bạc", rarity: "common", behavior: "calm", shape: "long", color: "#cfe3ee", accent: "#8fb6cc", value: 14, size: [8, 16], zones: [0, 1], tiers: [0, 1, 2], weight: 30, strength: 0.12, loot: { fish_meat: 1 }, desc: "Bơi thành đàn sát bờ, lấp lánh như những mảnh gương nhỏ." },
  { id: "carp", name: "Cá Chép Rêu", rarity: "common", behavior: "sinker", shape: "round", color: "#8fbf7a", accent: "#5f8f52", value: 20, size: [25, 50], zones: [0, 1], tiers: [0, 1, 2], weight: 24, strength: 0.25, loot: { fish_meat: 2 }, desc: "Lưng phủ rêu xanh, cứ bị kéo là lì lợm chúi xuống đáy." },
  { id: "puff", name: "Cá Nóc Phồng", rarity: "common", behavior: "jumper", shape: "puffer", color: "#ffd98a", accent: "#e0a04a", value: 22, size: [12, 24], zones: [0], tiers: [0, 1, 2], weight: 18, strength: 0.22, loot: { fish_meat: 1 }, desc: "Hễ giật mình là phồng lên rồi nảy tưng tưng trên mặt nước." },
  { id: "boot", name: "Chiếc Ủng Cũ", rarity: "common", behavior: "calm", shape: "boot", color: "#a8794f", accent: "#6f4a34", value: 6, size: [26, 30], zones: [0], tiers: [0, 1, 2], weight: 7, strength: 0.02, loot: { stone: 1 }, desc: "Không phải cá. Nhưng ai đó ở Rift Haven chắc đang đi tìm nó." },
  { id: "frog", name: "Ếch Vàng Lắm Lời", rarity: "uncommon", behavior: "jumper", shape: "frog", color: "#f2c14e", accent: "#c98f1f", value: 36, size: [10, 18], zones: [0, 1], tiers: [0, 1], weight: 9, strength: 0.38, loot: { fish_meat: 1, fish_scale: 1 }, desc: "Kêu ộp ộp suốt ngày. Người ta bảo ai bắt được sẽ gặp may." },
  { id: "sunfish", name: "Cá Mặt Trời Nhỏ", rarity: "uncommon", behavior: "zigzag", shape: "flat", color: "#ff9d6a", accent: "#ffd98a", value: 40, size: [18, 34], zones: [1], tiers: [0, 1], weight: 12, strength: 0.4, loot: { fish_meat: 1, fish_scale: 1 }, desc: "Thân dẹt màu cam, bơi lượn chữ chi để đón nắng." },
  { id: "catfish", name: "Cá Trê Râu Dài", rarity: "uncommon", behavior: "sinker", shape: "long", color: "#7a6a8a", accent: "#d9c7e8", value: 46, size: [40, 80], zones: [1, 2], tiers: [0, 1, 2], weight: 11, strength: 0.48, loot: { fish_meat: 2, fish_scale: 1 }, desc: "Nặng và bướng. Râu của nó dài hơn cả cần câu tre." },
  { id: "lantern", name: "Cá Đèn Lồng", rarity: "uncommon", behavior: "calm", shape: "round", color: "#6a7fd0", accent: "#ffe58a", value: 50, size: [14, 26], zones: [1, 2], tiers: [1, 2], weight: 10, strength: 0.34, loot: { fish_scale: 1, magic_crystal: 1 }, desc: "Chiếc đèn trên trán chỉ sáng khi trời đã ngả tối." },
  { id: "koi", name: "Cá Koi Hoa Anh Đào", rarity: "rare", behavior: "darter", shape: "koi", color: "#ffffff", accent: "#ff8fb0", value: 85, size: [35, 70], zones: [1, 2], tiers: [0, 1, 2], weight: 6, strength: 0.6, loot: { fish_scale: 2 }, desc: "Đốm hồng trên lưng nở như cánh hoa. Nó lao vụt đi mỗi khi bạn tưởng đã nắm chắc." },
  { id: "crystal_eel", name: "Lươn Pha Lê", rarity: "rare", behavior: "zigzag", shape: "eel", color: "#9fe8ff", accent: "#e6fbff", value: 100, size: [60, 120], zones: [2], tiers: [0, 1, 2], weight: 5, strength: 0.68, loot: { fish_scale: 1, magic_crystal: 1 }, desc: "Trong suốt như thuỷ tinh, quẫy liên hồi không nghỉ." },
  { id: "moon_ray", name: "Cá Đuối Trăng", rarity: "epic", behavior: "jumper", shape: "ray", color: "#b8a8ff", accent: "#f0e4ff", value: 170, size: [70, 140], zones: [2], tiers: [1, 2], weight: 2.6, strength: 0.8, loot: { fish_scale: 2, pearl: 1 }, desc: "Lướt dưới ánh trăng như một tấm áo choàng sống." },
  { id: "ghost_pike", name: "Cá Chó Bóng Ma", rarity: "epic", behavior: "ghost", shape: "long", color: "#d6f5ee", accent: "#7fe0c8", value: 190, size: [80, 150], zones: [2], tiers: [2], weight: 2.2, strength: 0.84, loot: { fish_scale: 2, pearl: 1 }, desc: "Thoắt ẩn thoắt hiện. Khi nó biến mất, hãy tin vào nhịp tay của mình." },
  { id: "star_dragon", name: "Cá Rồng Tinh Tú", rarity: "legendary", behavior: "dragon", shape: "dragon", color: "#ffd75e", accent: "#b48cff", value: 420, size: [120, 220], zones: [2], tiers: [2], weight: 0.9, strength: 1, loot: { pearl: 2, magic_crystal: 2 }, desc: "Truyền thuyết của Hồ Trăng. Chỉ trồi lên trong đêm, khi mặt nước đủ lặng và mồi đủ sáng." },
];

export const FISH_BY_ID = Object.fromEntries(FISH.map((f) => [f.id, f])) as Record<string, FishDef>;

export interface BaitDef {
  id: string;
  name: string;
  desc: string;
  cost: MatBag;
  /** Hệ số trọng số theo độ hiếm. */
  rarityBoost: Record<FishRarity, number>;
  /** Cá cắn câu nhanh hơn bao nhiêu (1 = bình thường). */
  biteSpeed: number;
  /** Cá khoẻ hơn bao nhiêu. */
  strength: number;
}

export const BAITS: BaitDef[] = [
  { id: "worm", name: "Mồi Giun", desc: "Miễn phí. Cá gì cũng thích một chút.", cost: {}, rarityBoost: { common: 1, uncommon: 1, rare: 1, epic: 1, legendary: 0 }, biteSpeed: 1, strength: 1 },
  { id: "fragrant", name: "Mồi Thơm", desc: "Cá cắn nhanh hơn, cá Khá và Hiếm xuất hiện nhiều hơn.", cost: { fish_meat: 2 }, rarityBoost: { common: 0.6, uncommon: 1.6, rare: 1.7, epic: 1.2, legendary: 0 }, biteSpeed: 1.35, strength: 1.05 },
  { id: "glow", name: "Mồi Phát Sáng", desc: "Gọi cá Hiếm và Sử thi. Chỉ mồi này mới dụ được cá Huyền thoại, nhưng cá sẽ khoẻ hơn.", cost: { magic_crystal: 1 }, rarityBoost: { common: 0.35, uncommon: 1, rare: 2.2, epic: 2.6, legendary: 3 }, biteSpeed: 1.1, strength: 1.15 },
];
export const BAIT_BY_ID = Object.fromEntries(BAITS.map((b) => [b.id, b])) as Record<string, BaitDef>;

export interface RodDef {
  id: string;
  name: string;
  desc: string;
  /** Hệ số bề cao khung xanh và tốc độ tụt thanh tiến độ. */
  bar: number;
  drain: number;
  unlockText: string;
  unlocked: (h: HavenSave) => boolean;
}

export const totalFish = (h: HavenSave) => Object.values(h.fish).reduce((s, f) => s + f.n, 0);

export const RODS: RodDef[] = [
  { id: "bamboo", name: "Cần Tre", desc: "Nhẹ tay, dễ dùng.", bar: 1, drain: 1, unlockText: "Có sẵn", unlocked: () => true },
  { id: "oak", name: "Cần Sồi", desc: "Khung xanh cao hơn 18%.", bar: 1.18, drain: 1, unlockText: "Bắt tổng cộng 15 con cá", unlocked: (h) => totalFish(h) >= 15 },
  {
    id: "moon", name: "Cần Trăng Bạc", desc: "Khung xanh cao hơn 10%, thanh tiến độ tụt chậm hơn 25%.", bar: 1.1, drain: 0.75,
    unlockText: "Bắt được một con cá Sử thi", unlocked: (h) => Object.keys(h.fish).some((id) => { const f = FISH_BY_ID[id]; return !!f && FISH_RARITY[f.rarity].order >= 3; }),
  },
];
export const ROD_BY_ID = Object.fromEntries(RODS.map((r) => [r.id, r])) as Record<string, RodDef>;

/* --------------------------------- cổ vật -------------------------------- */

export interface RelicDef {
  id: string;
  name: string;
  desc: string;
  color: string;
  /** Hình vẽ icon. */
  shape: "coin" | "mask" | "vase" | "compass" | "idol" | "key" | "crown" | "horn" | "scroll" | "lamp" | "gear" | "egg";
}

export const RELICS: RelicDef[] = [
  { id: "sun_coin", name: "Đồng Xu Mặt Trời", desc: "Tiền của một vương quốc đã chìm dưới cát. Mặt sau khắc hình cổng Rift.", color: "#f2c14e", shape: "coin" },
  { id: "moss_mask", name: "Mặt Nạ Rêu", desc: "Thợ săn rừng xưa đeo nó để nói chuyện với cây.", color: "#8fbf7a", shape: "mask" },
  { id: "tear_vase", name: "Bình Nước Mắt", desc: "Không bao giờ cạn, cũng không bao giờ đầy.", color: "#8fd3f0", shape: "vase" },
  { id: "rift_compass", name: "La Bàn Rift", desc: "Kim không chỉ hướng Bắc. Nó chỉ về vết nứt gần nhất.", color: "#b48cff", shape: "compass" },
  { id: "tiny_idol", name: "Tượng Thần Tí Hon", desc: "Vị thần của những việc nhỏ: tìm chìa khoá, nhớ tên người quen.", color: "#e8b06a", shape: "idol" },
  { id: "bone_key", name: "Chìa Khoá Xương", desc: "Chưa ai tìm ra cánh cửa nó mở.", color: "#f3ead8", shape: "key" },
  { id: "thorn_crown", name: "Vương Miện Gai", desc: "Của vị vua tự trồng lâu đài bằng hạt giống.", color: "#7fc65c", shape: "crown" },
  { id: "echo_horn", name: "Tù Và Vọng Âm", desc: "Thổi một lần, ba ngày sau mới nghe tiếng vọng lại.", color: "#d98a55", shape: "horn" },
  { id: "star_scroll", name: "Cuộn Giấy Sao", desc: "Bản đồ bầu trời của một đêm chưa từng xảy ra.", color: "#9db4e8", shape: "scroll" },
  { id: "ember_lamp", name: "Đèn Tàn Lửa", desc: "Ngọn lửa bên trong cháy bằng những câu chuyện kể dở.", color: "#ff9a4a", shape: "lamp" },
  { id: "clock_gear", name: "Bánh Răng Thời Gian", desc: "Quay ngược mỗi khi có ai nói dối gần nó.", color: "#cfd8e6", shape: "gear" },
  { id: "dream_egg", name: "Trứng Mộng", desc: "Ấm. Thỉnh thoảng khẽ rung. Không ai dám đập thử.", color: "#ff8fb0", shape: "egg" },
];
export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r])) as Record<string, RelicDef>;

/** Mỗi cổ vật trưng bày cộng 1% vàng nhận từ mini game. */
export const RELIC_GOLD_PCT = 1;

/* ------------------------------- bia cổ ngữ ------------------------------ */

export interface RuneDef {
  id: RuneId;
  name: string;
  glyph: string;
  color: string;
  /** Mô tả hiệu ứng ở cấp `lv`. */
  effect: (lv: number) => string;
  /** Giá trị mỗi cấp (đơn vị %). */
  perLevel: number;
  /** Nguyên liệu đặc trưng ngoài Mảnh Cổ Ngữ. */
  mat: MatId;
}

export const RUNE_MAX = 5;

export const RUNES: RuneDef[] = [
  { id: "might", name: "Ấn Sức Mạnh", glyph: "ᚠ", color: "#ff8a7a", perLevel: 1, mat: "combat_token", effect: (lv) => `+${lv}% sát thương` },
  { id: "guard", name: "Ấn Kiên Cố", glyph: "ᚢ", color: "#7ec8ff", perLevel: 1, mat: "defense_crystal", effect: (lv) => `-${lv}% sát thương nhận vào` },
  { id: "swift", name: "Ấn Tốc Hành", glyph: "ᚱ", color: "#9fe3a8", perLevel: 1, mat: "move_stone", effect: (lv) => `+${lv}% tốc chạy` },
  { id: "vital", name: "Ấn Sinh Lực", glyph: "ᛉ", color: "#7fe0a0", perLevel: 2, mat: "nature_essence", effect: (lv) => `+${lv * 2}% máu tối đa` },
  { id: "fortune", name: "Ấn Phú Quý", glyph: "ᚷ", color: "#f2c14e", perLevel: 3, mat: "pearl", effect: (lv) => `+${lv * 3}% vàng nhặt trong Rift` },
  { id: "wisdom", name: "Ấn Trí Tuệ", glyph: "ᛟ", color: "#b48cff", perLevel: 3, mat: "magic_crystal", effect: (lv) => `+${lv * 3}% kinh nghiệm từ Rift` },
];
export const RUNE_BY_ID = Object.fromEntries(RUNES.map((r) => [r.id, r])) as Record<RuneId, RuneDef>;

const RUNE_FRAG = [2, 3, 4, 6, 8];
const RUNE_MAT = [1, 1, 2, 2, 3];
const RUNE_GOLD = [100, 200, 350, 550, 800];

/** Chi phí khắc cấp kế tiếp của một ấn (lv = cấp hiện tại 0..4). */
export function runeCost(id: RuneId, lv: number): { mats: MatBag; gold: number } | null {
  if (lv >= RUNE_MAX) return null;
  const mats: MatBag = { rune_fragment: RUNE_FRAG[lv] };
  mats[RUNE_BY_ID[id].mat] = RUNE_MAT[lv];
  return { mats, gold: RUNE_GOLD[lv] };
}
